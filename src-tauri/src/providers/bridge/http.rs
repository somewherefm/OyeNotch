//! Separate, opt-in LAN `tiny_http` listener for Phone Bridge.
//!
//! Security guarantees:
//! - Completely separate from `127.0.0.1:5199` (only bound while user enables it).
//! - Rejects non-private remote IPs, invalid `Host` headers (DNS rebinding), and
//!   cross-origin `Origin` / `Sec-Fetch-Site` headers (no wildcard CORS ever).
//! - Every API route (except `GET /` and `POST /api/pair`) requires a valid
//!   `HttpOnly; SameSite=Strict` 256-bit session cookie.
//! - Streams uploads to disk with strict size/count caps and never auto-opens files.
//! - Zero command execution or Quick Actions routes reachable from the network.

use std::fs::File;
use std::io::Read;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::Duration;

use serde_json::json;
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

use super::auth::{
    PairResult, build_clear_cookie, build_session_cookie, extract_session_cookie, is_allowed_host,
    is_allowed_origin, is_allowed_remote_ip,
};
use super::files::{MAX_UPLOADS_PER_SESSION, UploadError, sanitize_filename, stream_upload};
use super::{BridgeInner, is_auto_stop_expired};
use crate::providers::now_ms;

const UI_HTML: &str = include_str!("ui.html");
const MAX_PAIR_BODY: u64 = 4 * 1024;
const MAX_TEXT_BODY: u64 = 64 * 1024;

pub fn serve(inner: Arc<BridgeInner>, server: Server, lan_ip: String, port: u16) {
    loop {
        if inner.stop_flag.load(Ordering::Relaxed) {
            break;
        }
        let now = now_ms();
        let auto_stop_at = inner.auto_stop_at.load(Ordering::Relaxed);
        if is_auto_stop_expired(now, auto_stop_at) {
            log::info!("phone-bridge: auto-stopping after inactivity");
            inner.stop_flag.store(true, Ordering::Relaxed);
            break;
        }

        let req = match server.recv_timeout(Duration::from_millis(250)) {
            Ok(Some(req)) => req,
            Ok(None) => continue,
            Err(_) => break,
        };

        handle_request(&inner, req, &lan_ip, port);
    }
    inner.mark_stopped();
}

fn header_value<'a>(req: &'a Request, name: &str) -> Option<&'a str> {
    req.headers()
        .iter()
        .find(|h| h.field.as_str().as_str().eq_ignore_ascii_case(name))
        .map(|h| h.value.as_str())
}

fn security_headers() -> Vec<Header> {
    vec![
        Header::from_bytes("X-Content-Type-Options", "nosniff").unwrap(),
        Header::from_bytes("Referrer-Policy", "no-referrer").unwrap(),
        Header::from_bytes("X-Frame-Options", "DENY").unwrap(),
        Header::from_bytes("Cache-Control", "no-store").unwrap(),
    ]
}

fn respond_json(req: Request, status: u16, body: serde_json::Value, extra_headers: Vec<Header>) {
    let mut res = Response::from_string(body.to_string()).with_status_code(StatusCode(status));
    res = res.with_header(Header::from_bytes("Content-Type", "application/json; charset=utf-8").unwrap());
    for h in security_headers() {
        res = res.with_header(h);
    }
    for h in extra_headers {
        res = res.with_header(h);
    }
    let _ = req.respond(res);
}

fn respond_html(req: Request, html: &str) {
    let mut res = Response::from_string(html).with_status_code(StatusCode(200));
    res = res.with_header(Header::from_bytes("Content-Type", "text/html; charset=utf-8").unwrap());
    for h in security_headers() {
        res = res.with_header(h);
    }
    let _ = req.respond(res);
}

fn read_limited_string(req: &mut Request, max_bytes: u64) -> Result<String, &'static str> {
    if let Some(len) = req.body_length()
        && len as u64 > max_bytes
    {
        return Err("body too large");
    }
    let mut buf = Vec::new();
    let reader = req.as_reader();
    let mut limited = reader.take(max_bytes + 1);
    limited.read_to_end(&mut buf).map_err(|_| "read failed")?;
    if buf.len() as u64 > max_bytes {
        return Err("body too large");
    }
    String::from_utf8(buf).map_err(|_| "invalid utf-8")
}

/// Validates private remote IP, exact `Host` header, and `Origin` / `Sec-Fetch-Site`.
fn passes_security_gate(req: &Request, lan_ip: &str, port: u16) -> Result<(), &'static str> {
    let Some(remote) = req.remote_addr() else {
        return Err("missing remote address");
    };
    if !is_allowed_remote_ip(remote.ip()) {
        return Err("non-private source IP rejected");
    }
    let host = header_value(req, "Host");
    if !is_allowed_host(host, lan_ip, port) {
        return Err("invalid Host header");
    }
    let origin = header_value(req, "Origin");
    if !is_allowed_origin(origin, lan_ip, port) {
        return Err("cross-origin request rejected");
    }
    if *req.method() == Method::Post
        && let Some(fetch_site) = header_value(req, "Sec-Fetch-Site")
        && !fetch_site.eq_ignore_ascii_case("same-origin")
        && !fetch_site.eq_ignore_ascii_case("none")
    {
        return Err("cross-site POST rejected");
    }
    Ok(())
}

fn handle_request(inner: &Arc<BridgeInner>, mut req: Request, lan_ip: &str, port: u16) {
    if let Err(reason) = passes_security_gate(&req, lan_ip, port) {
        respond_json(req, 403, json!({ "error": reason }), vec![]);
        return;
    }

    let raw_url = req.url().to_string();
    let (path, query) = raw_url.split_once('?').unwrap_or((&raw_url, ""));
    let method = req.method().clone();

    // Serve the self-contained mobile web UI.
    if method == Method::Get && path == "/" {
        respond_html(req, UI_HTML);
        return;
    }

    // Pairing endpoint: PIN → HttpOnly SameSite=Strict session cookie.
    if method == Method::Post && path == "/api/pair" {
        let body = match read_limited_string(&mut req, MAX_PAIR_BODY) {
            Ok(b) => b,
            Err(e) => return respond_json(req, 400, json!({ "error": e }), vec![]),
        };
        let pin = serde_json::from_str::<serde_json::Value>(&body)
            .ok()
            .and_then(|v| v["pin"].as_str().map(str::to_string))
            .unwrap_or_default();

        let result = inner.verify_pin(&pin);
        match result {
            PairResult::Paired(token) => {
                inner.touch_activity();
                let cookie = Header::from_bytes("Set-Cookie", build_session_cookie(&token)).unwrap();
                respond_json(req, 200, json!({ "ok": true }), vec![cookie]);
            }
            PairResult::Invalid { attempts_left } => {
                respond_json(
                    req,
                    401,
                    json!({ "error": format!("Wrong PIN ({attempts_left} attempts left)") }),
                    vec![],
                );
            }
            PairResult::LockedOut { until_ms, .. } => {
                let secs = until_ms.saturating_sub(now_ms()) / 1000;
                let mins = secs.div_ceil(60).max(1);
                respond_json(
                    req,
                    429,
                    json!({ "error": format!("Too many attempts. Locked for ~{mins} min.") }),
                    vec![],
                );
            }
        }
        return;
    }

    // Logout clears the session cookie and revokes the token.
    if method == Method::Post && path == "/api/logout" {
        if let Some(token) = extract_session_cookie(header_value(&req, "Cookie")) {
            inner.revoke_token(&token);
        }
        let clear = Header::from_bytes("Set-Cookie", build_clear_cookie()).unwrap();
        respond_json(req, 200, json!({ "ok": true }), vec![clear]);
        return;
    }

    // All remaining endpoints require a valid authenticated session cookie.
    let token = extract_session_cookie(header_value(&req, "Cookie"));
    let authed = token.as_deref().is_some_and(|t| inner.is_valid_token(t));
    if !authed {
        respond_json(req, 401, json!({ "error": "authentication required" }), vec![]);
        return;
    }

    inner.touch_activity();

    match (method, path) {
        (Method::Get, "/api/state") => {
            let (max_file_mb, items) = inner.phone_state_snapshot();
            let approvals = if crate::providers::agy_hooks::mirror_to_phone_enabled(inner.hub.app()) {
                crate::providers::agy_hooks::pending_approvals()
            } else {
                Vec::new()
            };
            respond_json(
                req,
                200,
                json!({ "maxFileMb": max_file_mb, "items": items, "approvals": approvals }),
                vec![],
            );
        }
        (Method::Post, "/api/approval") => {
            if !crate::providers::agy_hooks::mirror_to_phone_enabled(inner.hub.app()) {
                return respond_json(
                    req,
                    403,
                    json!({ "error": "approval mirroring disabled" }),
                    vec![],
                );
            }
            let body = match read_limited_string(&mut req, MAX_PAIR_BODY) {
                Ok(b) => b,
                Err(e) => return respond_json(req, 400, json!({ "error": e }), vec![]),
            };
            let parsed = serde_json::from_str::<serde_json::Value>(&body).ok();
            let id = parsed
                .as_ref()
                .and_then(|v| v["id"].as_str())
                .unwrap_or_default();
            let decision = parsed
                .as_ref()
                .and_then(|v| v["decision"].as_str())
                .and_then(crate::providers::agy_hooks::ApprovalDecision::parse);
            let Some(decision) = decision else {
                return respond_json(req, 400, json!({ "error": "invalid decision" }), vec![]);
            };
            let resolved = crate::providers::agy_hooks::resolve_approval(id, decision);
            respond_json(req, 200, json!({ "ok": resolved }), vec![]);
        }
        (Method::Post, "/api/text") => {
            let body = match read_limited_string(&mut req, MAX_TEXT_BODY) {
                Ok(b) => b,
                Err(e) => return respond_json(req, 413, json!({ "error": e }), vec![]),
            };
            let text = serde_json::from_str::<serde_json::Value>(&body)
                .ok()
                .and_then(|v| v["text"].as_str().map(str::to_string))
                .unwrap_or_default();
            if text.trim().is_empty() {
                return respond_json(req, 400, json!({ "error": "empty text" }), vec![]);
            }
            inner.receive_text(text);
            respond_json(req, 200, json!({ "ok": true }), vec![]);
        }
        (Method::Post, "/api/upload") => {
            if !inner.try_reserve_upload_slot() {
                return respond_json(
                    req,
                    429,
                    json!({ "error": format!("Session upload cap ({MAX_UPLOADS_PER_SESSION}) reached") }),
                    vec![],
                );
            }
            let (dir, max_bytes) = inner.upload_config();
            if let Some(len) = req.body_length()
                && len as u64 > max_bytes
            {
                return respond_json(
                    req,
                    413,
                    json!({ "error": format!("File exceeds {} MB limit", max_bytes / (1024 * 1024)) }),
                    vec![],
                );
            }
            let raw_name = parse_query_param(query, "name")
                .or_else(|| header_value(&req, "X-Filename").map(str::to_string))
                .unwrap_or_else(|| "upload.bin".to_string());

            let result = stream_upload(&dir, &raw_name, req.as_reader(), max_bytes);
            match result {
                Ok((path, name, size)) => {
                    inner.receive_file(path, name.clone(), size);
                    respond_json(req, 200, json!({ "ok": true, "name": name, "size": size }), vec![]);
                }
                Err(UploadError::TooLarge { max_bytes }) => {
                    respond_json(
                        req,
                        413,
                        json!({ "error": format!("File exceeds {} MB limit", max_bytes / (1024 * 1024)) }),
                        vec![],
                    );
                }
                Err(UploadError::Io(e)) => {
                    respond_json(req, 500, json!({ "error": format!("Save failed: {e}") }), vec![]);
                }
            }
        }
        (Method::Get, p) if p.starts_with("/api/shared/") => {
            let id = &p["/api/shared/".len()..];
            let Some((path, name)) = inner.lookup_shared_file(id) else {
                return respond_json(req, 404, json!({ "error": "shared file not found" }), vec![]);
            };
            let Ok(file) = File::open(&path) else {
                return respond_json(req, 404, json!({ "error": "file missing on disk" }), vec![]);
            };
            let size = file.metadata().ok().map(|m| m.len() as usize);
            let safe_disp = sanitize_filename(&name).replace('"', "");
            let mut res = Response::new(
                StatusCode(200),
                security_headers(),
                file,
                size,
                None,
            );
            res = res.with_header(
                Header::from_bytes("Content-Type", "application/octet-stream").unwrap(),
            );
            res = res.with_header(
                Header::from_bytes(
                    "Content-Disposition",
                    format!("attachment; filename=\"{safe_disp}\""),
                )
                .unwrap(),
            );
            let _ = req.respond(res);
        }
        _ => {
            respond_json(req, 404, json!({ "error": "not found" }), vec![]);
        }
    }
}

fn parse_query_param(query: &str, key: &str) -> Option<String> {
    let parsed = url::Url::parse(&format!("http://localhost/?{query}")).ok()?;
    parsed
        .query_pairs()
        .find(|(k, _)| k == key)
        .map(|(_, v)| v.into_owned())
}
