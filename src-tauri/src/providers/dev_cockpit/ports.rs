//! In-process TCP listening port discovery via Win32 `GetExtendedTcpTable`,
//! LAN exposure detection, primary LAN IPv4 lookup, and safe process termination.

use std::collections::HashMap;
use std::net::{Ipv4Addr, Ipv6Addr, UdpSocket};

use serde::Serialize;

use crate::providers::process;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListeningPort {
    pub port: u16,
    pub pid: u32,
    pub process_name: String,
    pub process_stem: String,
    pub bind_addr: String,
    pub lan_exposed: bool,
    pub url: String,
    pub lan_url: Option<String>,
}

const SYSTEM_STEMS: &[&str] = &[
    "",
    "system",
    "svchost",
    "services",
    "lsass",
    "spoolsv",
    "wininit",
    "winlogon",
    "csrss",
    "smss",
    "dwm",
    "explorer",
    "searchhost",
    "sihost",
    "taskhostw",
    "dynamic-island",
    "island-for-windows",
];

const DEV_RUNTIMES: &[&str] = &[
    "node",
    "bun",
    "deno",
    "python",
    "python3",
    "uvicorn",
    "gunicorn",
    "cargo",
    "rustc",
    "go",
    "ruby",
    "php",
    "java",
    "javaw",
    "dotnet",
    "vite",
    "esbuild",
    "next",
    "caddy",
    "nginx",
    "httpd",
    "postgres",
    "mysqld",
    "redis-server",
    "mongod",
    "wslrelay",
    "com.docker.backend",
    "docker-proxy",
    "air",
    "hugo",
    "jekyll",
];

#[derive(Debug, Clone)]
struct RawListener {
    port: u16,
    pid: u32,
    bind_addr: String,
    lan_exposed: bool,
}

/// Converts Windows `dwLocalPort` (network byte order in the low 16 bits) to host `u16`.
fn ntohs_port(raw: u32) -> u16 {
    u16::from_be((raw & 0xFFFF) as u16)
}

fn is_lan_exposed_v4(ip: Ipv4Addr) -> bool {
    ip.is_unspecified() || !ip.is_loopback()
}

fn is_lan_exposed_v6(ip: Ipv6Addr) -> bool {
    if ip.is_unspecified() {
        return true;
    }
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_lan_exposed_v4(v4);
    }
    !ip.is_loopback()
}

fn is_private_v4(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    a == 10 || (a == 172 && (16..=31).contains(&b)) || (a == 192 && b == 168)
}

/// Primary private LAN IPv4 via a zero-packet UDP route lookup (`192.0.2.1:80`).
pub fn detect_lan_ip() -> Option<String> {
    let sock = UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect("192.0.2.1:80").ok()?;
    match sock.local_addr().ok()?.ip() {
        std::net::IpAddr::V4(v4) if is_private_v4(v4) => Some(v4.to_string()),
        _ => None,
    }
}

fn is_common_dev_port(port: u16) -> bool {
    matches!(
        port,
        1313 | 1420
            | 3000..=3999
            | 4000..=4999
            | 5000..=5999
            | 8000..=8999
            | 9000..=9999
            | 24678
    )
}

fn should_include(port: u16, pid: u32, stem: &str, filter: &str, own_pid: u32) -> bool {
    if pid == 0 || pid == 4 || pid == own_pid || port == 0 || port == 5199 {
        return false;
    }
    if SYSTEM_STEMS.contains(&stem) {
        return false;
    }
    if filter == "all" {
        return port >= 1024 || DEV_RUNTIMES.contains(&stem);
    }
    DEV_RUNTIMES.contains(&stem) || is_common_dev_port(port)
}

fn merge_and_filter(
    raw: Vec<RawListener>,
    filter: &str,
    lan_ip: Option<&str>,
    own_pid: u32,
    mut resolve_proc: impl FnMut(u32) -> (String, String),
) -> Vec<ListeningPort> {
    let mut merged: HashMap<(u16, u32), RawListener> = HashMap::new();
    for item in raw {
        merged
            .entry((item.port, item.pid))
            .and_modify(|prev| {
                if item.lan_exposed && !prev.lan_exposed {
                    prev.lan_exposed = true;
                    prev.bind_addr = item.bind_addr.clone();
                }
            })
            .or_insert(item);
    }

    let mut out = Vec::new();
    for ((port, pid), item) in merged {
        let (process_name, process_stem) = resolve_proc(pid);
        if !should_include(port, pid, &process_stem, filter, own_pid) {
            continue;
        }
        let lan_url = if item.lan_exposed {
            lan_ip.map(|ip| format!("http://{ip}:{port}"))
        } else {
            None
        };
        out.push(ListeningPort {
            port,
            pid,
            process_name,
            process_stem,
            bind_addr: item.bind_addr,
            lan_exposed: item.lan_exposed,
            url: format!("http://localhost:{port}"),
            lan_url,
        });
    }
    out.sort_by(|a, b| a.port.cmp(&b.port).then_with(|| a.pid.cmp(&b.pid)));
    out
}

pub fn list_listening_ports(filter: &str, lan_ip: Option<&str>) -> Vec<ListeningPort> {
    let raw = query_tcp_listeners();
    let own_pid = std::process::id();
    let mut proc_cache: HashMap<u32, (String, String)> = HashMap::new();
    merge_and_filter(raw, filter, lan_ip, own_pid, |pid| {
        proc_cache
            .entry(pid)
            .or_insert_with(|| {
                if let Some(path) = process::exe_path(pid) {
                    let stem = process::exe_stem(&path);
                    let name = process::app_name(&path);
                    (name, stem)
                } else {
                    (format!("PID {pid}"), String::new())
                }
            })
            .clone()
    })
}

#[cfg(windows)]
fn query_tcp_listeners() -> Vec<RawListener> {
    let mut out = query_tcp_v4();
    out.extend(query_tcp_v6());
    out
}

#[cfg(not(windows))]
fn query_tcp_listeners() -> Vec<RawListener> {
    vec![]
}

#[cfg(windows)]
fn query_tcp_v4() -> Vec<RawListener> {
    use windows::Win32::Foundation::ERROR_INSUFFICIENT_BUFFER;
    use windows::Win32::NetworkManagement::IpHelper::{
        GetExtendedTcpTable, MIB_TCPROW_OWNER_PID, MIB_TCPTABLE_OWNER_PID,
        TCP_TABLE_OWNER_PID_LISTENER,
    };
    use windows::Win32::Networking::WinSock::AF_INET;

    let mut size = 0u32;
    let first = unsafe {
        GetExtendedTcpTable(
            None,
            &mut size,
            false,
            AF_INET.0 as u32,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        )
    };
    if first != ERROR_INSUFFICIENT_BUFFER.0 || size == 0 {
        return vec![];
    }

    let mut buf = vec![0u8; size as usize + 1024];
    let mut cap = buf.len() as u32;
    let status = unsafe {
        GetExtendedTcpTable(
            Some(buf.as_mut_ptr().cast()),
            &mut cap,
            false,
            AF_INET.0 as u32,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        )
    };
    if status != 0 {
        return vec![];
    }

    let header_size = std::mem::offset_of!(MIB_TCPTABLE_OWNER_PID, table);
    if (cap as usize) < header_size {
        return vec![];
    }
    let table_ptr = buf.as_ptr() as *const MIB_TCPTABLE_OWNER_PID;
    let count = unsafe { (*table_ptr).dwNumEntries as usize };
    let max_rows = (buf.len().saturating_sub(header_size)) / size_of::<MIB_TCPROW_OWNER_PID>();
    let count = count.min(max_rows);
    let rows_ptr = unsafe { buf.as_ptr().add(header_size) as *const MIB_TCPROW_OWNER_PID };

    let mut out = Vec::with_capacity(count);
    for i in 0..count {
        let row = unsafe { std::ptr::read_unaligned(rows_ptr.add(i)) };
        let ip = Ipv4Addr::from(row.dwLocalAddr.to_ne_bytes());
        out.push(RawListener {
            port: ntohs_port(row.dwLocalPort),
            pid: row.dwOwningPid,
            bind_addr: ip.to_string(),
            lan_exposed: is_lan_exposed_v4(ip),
        });
    }
    out
}

#[cfg(windows)]
fn query_tcp_v6() -> Vec<RawListener> {
    use windows::Win32::Foundation::ERROR_INSUFFICIENT_BUFFER;
    use windows::Win32::NetworkManagement::IpHelper::{
        GetExtendedTcpTable, MIB_TCP6ROW_OWNER_PID, MIB_TCP6TABLE_OWNER_PID,
        TCP_TABLE_OWNER_PID_LISTENER,
    };
    use windows::Win32::Networking::WinSock::AF_INET6;

    let mut size = 0u32;
    let first = unsafe {
        GetExtendedTcpTable(
            None,
            &mut size,
            false,
            AF_INET6.0 as u32,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        )
    };
    if first != ERROR_INSUFFICIENT_BUFFER.0 || size == 0 {
        return vec![];
    }

    let mut buf = vec![0u8; size as usize + 1024];
    let mut cap = buf.len() as u32;
    let status = unsafe {
        GetExtendedTcpTable(
            Some(buf.as_mut_ptr().cast()),
            &mut cap,
            false,
            AF_INET6.0 as u32,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        )
    };
    if status != 0 {
        return vec![];
    }

    let header_size = std::mem::offset_of!(MIB_TCP6TABLE_OWNER_PID, table);
    if (cap as usize) < header_size {
        return vec![];
    }
    let table_ptr = buf.as_ptr() as *const MIB_TCP6TABLE_OWNER_PID;
    let count = unsafe { (*table_ptr).dwNumEntries as usize };
    let max_rows = (buf.len().saturating_sub(header_size)) / size_of::<MIB_TCP6ROW_OWNER_PID>();
    let count = count.min(max_rows);
    let rows_ptr = unsafe { buf.as_ptr().add(header_size) as *const MIB_TCP6ROW_OWNER_PID };

    let mut out = Vec::with_capacity(count);
    for i in 0..count {
        let row = unsafe { std::ptr::read_unaligned(rows_ptr.add(i)) };
        let ip = Ipv6Addr::from(row.ucLocalAddr);
        out.push(RawListener {
            port: ntohs_port(row.dwLocalPort),
            pid: row.dwOwningPid,
            bind_addr: ip.to_string(),
            lan_exposed: is_lan_exposed_v6(ip),
        });
    }
    out
}

/// Terminates a user-owned dev server process after frontend confirmation.
#[cfg(windows)]
pub fn stop_process(pid: u32) -> Result<(), String> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_TERMINATE, TerminateProcess};

    if pid == 0 || pid == 4 || pid == std::process::id() {
        return Err("refusing to stop protected process".into());
    }
    if let Some(path) = process::exe_path(pid) {
        let stem = process::exe_stem(&path);
        if SYSTEM_STEMS.contains(&stem.as_str()) {
            return Err(format!("refusing to stop system process '{stem}'"));
        }
    }
    unsafe {
        let handle = OpenProcess(PROCESS_TERMINATE, false, pid)
            .map_err(|e| format!("cannot access process {pid}: {e}"))?;
        let res = TerminateProcess(handle, 1);
        let _ = CloseHandle(handle);
        res.map_err(|e| format!("failed to stop process {pid}: {e}"))
    }
}

#[cfg(not(windows))]
pub fn stop_process(_pid: u32) -> Result<(), String> {
    Err("stopping processes is only supported on Windows".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_network_byte_order_ports() {
        // 3000 = 0x0BB8 -> network bytes [0x0B, 0xB8] -> little-endian u16 0xB80B
        assert_eq!(ntohs_port(0xB80B), 3000);
        // 80 = 0x0050 -> network bytes [0x00, 0x50] -> little-endian u16 0x5000
        assert_eq!(ntohs_port(0x5000), 80);
        // 5173 = 0x1435 -> network bytes [0x14, 0x35] -> little-endian u16 0x3514
        assert_eq!(ntohs_port(0x3514), 5173);
    }

    #[test]
    fn classifies_bind_addresses_for_lan_exposure() {
        assert!(!is_lan_exposed_v4(Ipv4Addr::LOCALHOST));
        assert!(is_lan_exposed_v4(Ipv4Addr::UNSPECIFIED));
        assert!(is_lan_exposed_v4(Ipv4Addr::new(192, 168, 1, 42)));

        assert!(!is_lan_exposed_v6(Ipv6Addr::LOCALHOST));
        assert!(is_lan_exposed_v6(Ipv6Addr::UNSPECIFIED));
        assert!(!is_lan_exposed_v6("::ffff:127.0.0.1".parse().unwrap()));
        assert!(is_lan_exposed_v6("::ffff:192.168.1.42".parse().unwrap()));
    }

    #[test]
    fn filters_and_merges_dual_stack_listeners() {
        let raw = vec![
            RawListener {
                port: 5173,
                pid: 1001,
                bind_addr: "127.0.0.1".into(),
                lan_exposed: false,
            },
            RawListener {
                port: 5173,
                pid: 1001,
                bind_addr: "::".into(),
                lan_exposed: true,
            },
            RawListener {
                port: 3000,
                pid: 1002,
                bind_addr: "127.0.0.1".into(),
                lan_exposed: false,
            },
            RawListener {
                port: 5199,
                pid: 9999,
                bind_addr: "127.0.0.1".into(),
                lan_exposed: false,
            },
            RawListener {
                port: 49152,
                pid: 500,
                bind_addr: "0.0.0.0".into(),
                lan_exposed: true,
            },
        ];

        let list = merge_and_filter(raw, "dev", Some("192.168.1.42"), 7777, |pid| match pid {
            1001 => ("Bun".into(), "bun".into()),
            1002 => ("Node.js".into(), "node".into()),
            500 => ("Service Host".into(), "svchost".into()),
            _ => ("Other".into(), "other".into()),
        });

        assert_eq!(list.len(), 2);
        assert_eq!(list[0].port, 3000);
        assert!(!list[0].lan_exposed);
        assert_eq!(list[0].lan_url, None);

        assert_eq!(list[1].port, 5173);
        assert!(list[1].lan_exposed);
        assert_eq!(list[1].lan_url.as_deref(), Some("http://192.168.1.42:5173"));
    }
}
