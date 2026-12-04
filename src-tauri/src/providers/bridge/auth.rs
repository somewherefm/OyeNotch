//! Security primitives for Phone Bridge:
//! - Cryptographic 6-digit PIN & 256-bit session tokens (`getrandom`)
//! - Rate-limiting with 5-attempt lockout (5 minutes)
//! - Private-IP allowlist (RFC 1918 + loopback only)
//! - Strict `Host` & `Origin` validation (blocks DNS rebinding & cross-origin POST)
//! - Constant-time token comparison and `HttpOnly; SameSite=Strict` cookie parsing

use std::collections::HashSet;
use std::net::{IpAddr, Ipv4Addr};

use base64::Engine;

pub const MAX_PIN_FAILURES: u32 = 5;
pub const LOCKOUT_MS: u64 = 5 * 60_000;
pub const SESSION_COOKIE_NAME: &str = "myisland_bridge";

/// Cryptographically random 6-digit numeric PIN (`000000`..`999999`) via rejection sampling.
pub fn generate_pin() -> String {
    // Largest multiple of 1_000_000 below u32::MAX to avoid modulo bias.
    const LIMIT: u32 = 4_294_000_000;
    loop {
        let mut buf = [0u8; 4];
        if getrandom::fill(&mut buf).is_err() {
            return "000000".to_string();
        }
        let n = u32::from_le_bytes(buf);
        if n < LIMIT {
            return format!("{:06}", n % 1_000_000);
        }
    }
}

/// Cryptographically random 256-bit session token encoded as URL-safe base64.
pub fn generate_token() -> String {
    let mut buf = [0u8; 32];
    let _ = getrandom::fill(&mut buf);
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(buf)
}

/// Constant-time byte comparison to avoid timing side channels on PINs/tokens.
pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn is_private_or_loopback_v4(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    a == 127 || a == 10 || (a == 172 && (16..=31).contains(&b)) || (a == 192 && b == 168)
}

/// Rejects any non-private, non-loopback source IP (strictly RFC 1918 + loopback).
pub fn is_allowed_remote_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_private_or_loopback_v4(v4),
        IpAddr::V6(v6) => {
            if v6.is_loopback() {
                return true;
            }
            if let Some(v4) = v6.to_ipv4_mapped() {
                return is_private_or_loopback_v4(v4);
            }
            false
        }
    }
}

/// Validates `Host` header against our bound LAN IP/port (or loopback) to block DNS rebinding.
pub fn is_allowed_host(host: Option<&str>, lan_ip: &str, port: u16) -> bool {
    let Some(raw) = host.map(str::trim).filter(|s| !s.is_empty()) else {
        return false;
    };
    let lower = raw.to_ascii_lowercase();
    let expected_lan = format!("{}:{port}", lan_ip.to_ascii_lowercase());
    let expected_v4 = format!("127.0.0.1:{port}");
    let expected_local = format!("localhost:{port}");
    lower == expected_lan || lower == expected_v4 || lower == expected_local
}

/// Validates `Origin` header when present (blocks cross-origin drive-by POSTs; no wildcard CORS).
pub fn is_allowed_origin(origin: Option<&str>, lan_ip: &str, port: u16) -> bool {
    let Some(raw) = origin.map(str::trim).filter(|s| !s.is_empty()) else {
        // Same-origin GET / direct navigation may omit Origin.
        return true;
    };
    let lower = raw.to_ascii_lowercase();
    let expected_lan = format!("http://{}:{port}", lan_ip.to_ascii_lowercase());
    let expected_v4 = format!("http://127.0.0.1:{port}");
    let expected_local = format!("http://localhost:{port}");
    lower == expected_lan || lower == expected_v4 || lower == expected_local
}

/// Parses `Cookie: ...; myisland_bridge=<token>; ...` safely.
pub fn extract_session_cookie(cookie_header: Option<&str>) -> Option<String> {
    let raw = cookie_header?;
    for part in raw.split(';') {
        let trimmed = part.trim();
        if let Some((name, val)) = trimmed.split_once('=')
            && name.trim() == SESSION_COOKIE_NAME
        {
            let token = val.trim();
            if !token.is_empty() && token.len() <= 128 {
                return Some(token.to_string());
            }
        }
    }
    None
}

pub fn build_session_cookie(token: &str) -> String {
    format!("{SESSION_COOKIE_NAME}={token}; Path=/; HttpOnly; SameSite=Strict")
}

pub fn build_clear_cookie() -> String {
    format!("{SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0")
}

#[derive(Debug, PartialEq, Eq)]
pub enum PairResult {
    Paired(String),
    Invalid { attempts_left: u32 },
    LockedOut { until_ms: u64, newly_locked: bool },
}

/// In-memory PIN + session token state, cleared whenever the bridge stops.
#[derive(Debug, Default)]
pub struct AuthState {
    pub pin: String,
    pub tokens: HashSet<String>,
    pub failed_attempts: u32,
    pub locked_until_ms: Option<u64>,
}

impl AuthState {
    pub fn reset_with_new_pin(&mut self) -> String {
        let pin = generate_pin();
        self.pin = pin.clone();
        self.tokens.clear();
        self.failed_attempts = 0;
        self.locked_until_ms = None;
        pin
    }

    pub fn clear(&mut self) {
        self.pin.clear();
        self.tokens.clear();
        self.failed_attempts = 0;
        self.locked_until_ms = None;
    }

    pub fn active_lockout(&self, now_ms: u64) -> Option<u64> {
        self.locked_until_ms.filter(|&until| until > now_ms)
    }

    pub fn verify_pin(&mut self, submitted: &str, now_ms: u64) -> PairResult {
        if let Some(until) = self.active_lockout(now_ms) {
            return PairResult::LockedOut {
                until_ms: until,
                newly_locked: false,
            };
        }
        // Clear expired lockout.
        if self.locked_until_ms.is_some() {
            self.locked_until_ms = None;
            self.failed_attempts = 0;
        }
        let clean = submitted.trim();
        if !self.pin.is_empty() && constant_time_eq(clean.as_bytes(), self.pin.as_bytes()) {
            self.failed_attempts = 0;
            let token = generate_token();
            self.tokens.insert(token.clone());
            return PairResult::Paired(token);
        }

        self.failed_attempts = self.failed_attempts.saturating_add(1);
        if self.failed_attempts >= MAX_PIN_FAILURES {
            let until = now_ms.saturating_add(LOCKOUT_MS);
            self.locked_until_ms = Some(until);
            return PairResult::LockedOut {
                until_ms: until,
                newly_locked: true,
            };
        }
        PairResult::Invalid {
            attempts_left: MAX_PIN_FAILURES - self.failed_attempts,
        }
    }

    pub fn is_valid_token(&self, candidate: &str) -> bool {
        self.tokens
            .iter()
            .any(|t| constant_time_eq(t.as_bytes(), candidate.as_bytes()))
    }

    pub fn revoke_token(&mut self, candidate: &str) {
        self.tokens
            .retain(|t| !constant_time_eq(t.as_bytes(), candidate.as_bytes()));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::Ipv6Addr;

    #[test]
    fn allows_only_private_and_loopback_ips() {
        assert!(is_allowed_remote_ip(IpAddr::V4(Ipv4Addr::new(192, 168, 1, 42))));
        assert!(is_allowed_remote_ip(IpAddr::V4(Ipv4Addr::new(10, 0, 0, 5))));
        assert!(is_allowed_remote_ip(IpAddr::V4(Ipv4Addr::new(172, 16, 0, 1))));
        assert!(is_allowed_remote_ip(IpAddr::V4(Ipv4Addr::new(172, 31, 255, 254))));
        assert!(is_allowed_remote_ip(IpAddr::V4(Ipv4Addr::new(127, 0, 0, 1))));
        assert!(is_allowed_remote_ip(IpAddr::V6(Ipv6Addr::LOCALHOST)));
        assert!(is_allowed_remote_ip(IpAddr::V6(
            Ipv4Addr::new(192, 168, 0, 10).to_ipv6_mapped()
        )));

        // Public & non-RFC1918 addresses must be rejected.
        assert!(!is_allowed_remote_ip(IpAddr::V4(Ipv4Addr::new(8, 8, 8, 8))));
        assert!(!is_allowed_remote_ip(IpAddr::V4(Ipv4Addr::new(172, 15, 0, 1))));
        assert!(!is_allowed_remote_ip(IpAddr::V4(Ipv4Addr::new(172, 32, 0, 1))));
        assert!(!is_allowed_remote_ip(IpAddr::V4(Ipv4Addr::new(169, 254, 1, 1))));
        assert!(!is_allowed_remote_ip(IpAddr::V6(
            Ipv4Addr::new(1, 1, 1, 1).to_ipv6_mapped()
        )));
    }

    #[test]
    fn validates_host_and_origin_against_dns_rebinding_and_csrf() {
        assert!(is_allowed_host(Some("192.168.1.10:5201"), "192.168.1.10", 5201));
        assert!(is_allowed_host(Some("127.0.0.1:5201"), "192.168.1.10", 5201));
        assert!(is_allowed_host(Some("localhost:5201"), "192.168.1.10", 5201));
        // DNS rebinding / mismatched port / missing Host rejected.
        assert!(!is_allowed_host(None, "192.168.1.10", 5201));
        assert!(!is_allowed_host(Some("evil.rebind.attacker:5201"), "192.168.1.10", 5201));
        assert!(!is_allowed_host(Some("192.168.1.10:9999"), "192.168.1.10", 5201));

        // Origin validation blocks cross-origin POSTs.
        assert!(is_allowed_origin(None, "192.168.1.10", 5201));
        assert!(is_allowed_origin(
            Some("http://192.168.1.10:5201"),
            "192.168.1.10",
            5201
        ));
        assert!(!is_allowed_origin(
            Some("https://evil.example.com"),
            "192.168.1.10",
            5201
        ));
        assert!(!is_allowed_origin(
            Some("http://192.168.1.10:8080"),
            "192.168.1.10",
            5201
        ));
    }

    #[test]
    fn rate_limits_pin_attempts_and_locks_out_after_five_failures() {
        let mut auth = AuthState::default();
        auth.pin = "482913".to_string();

        for i in 1..5u32 {
            assert_eq!(
                auth.verify_pin("000000", 1_000 + u64::from(i) * 100),
                PairResult::Invalid {
                    attempts_left: MAX_PIN_FAILURES - i
                }
            );
        }
        // 5th failure triggers 5-minute lockout.
        assert_eq!(
            auth.verify_pin("000000", 2_000),
            PairResult::LockedOut {
                until_ms: 2_000 + LOCKOUT_MS,
                newly_locked: true
            }
        );
        // Even the right PIN is rejected while locked out.
        assert_eq!(
            auth.verify_pin("482913", 2_000 + LOCKOUT_MS - 1),
            PairResult::LockedOut {
                until_ms: 2_000 + LOCKOUT_MS,
                newly_locked: false
            }
        );
        // After lockout expires, valid PIN pairs and issues a 256-bit token.
        let res = auth.verify_pin("482913", 2_000 + LOCKOUT_MS + 1);
        match res {
            PairResult::Paired(token) => {
                assert!(token.len() >= 40);
                assert!(auth.is_valid_token(&token));
            }
            other => panic!("expected Paired, got {other:?}"),
        }
    }

    #[test]
    fn parses_session_cookie_cleanly() {
        assert_eq!(
            extract_session_cookie(Some("foo=1; myisland_bridge=abcDEF_123; bar=2")),
            Some("abcDEF_123".to_string())
        );
        assert_eq!(extract_session_cookie(Some("other=1")), None);
        assert_eq!(extract_session_cookie(None), None);
    }
}
