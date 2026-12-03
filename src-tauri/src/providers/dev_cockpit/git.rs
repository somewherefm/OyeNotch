//! Non-blocking git repository status using `git status --porcelain=v2 --branch`.

use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use serde::Serialize;

const GIT_TIMEOUT: Duration = Duration::from_secs(4);
const MAX_OUTPUT: u64 = 256 * 1024;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub is_repo: bool,
    pub branch: Option<String>,
    pub detached: bool,
    pub ahead: u32,
    pub behind: u32,
    pub staged: u32,
    pub unstaged: u32,
    pub untracked: u32,
    pub conflicted: u32,
    pub clean: bool,
}

pub fn inspect_git(cwd: &Path) -> GitStatus {
    if !cwd.is_dir() {
        return GitStatus::default();
    }

    let mut cmd = Command::new("git");
    cmd.args(["status", "--porcelain=v2", "--branch"])
        .current_dir(cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let Ok(mut child) = cmd.spawn() else {
        return GitStatus::default();
    };

    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => break,
            Ok(None) if started.elapsed() < GIT_TIMEOUT => {
                std::thread::sleep(Duration::from_millis(40));
            }
            Ok(Some(_)) => return GitStatus::default(),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return GitStatus::default();
            }
        }
    }

    let mut output = String::new();
    if let Some(stdout) = child.stdout.take() {
        let _ = stdout.take(MAX_OUTPUT).read_to_string(&mut output);
    }
    parse_porcelain_v2(&output)
}

pub fn parse_porcelain_v2(output: &str) -> GitStatus {
    let mut status = GitStatus {
        is_repo: true,
        ..Default::default()
    };
    let mut oid: Option<String> = None;

    for line in output.lines() {
        if let Some(rest) = line.strip_prefix("# branch.head ") {
            let name = rest.trim();
            if name == "(detached)" {
                status.detached = true;
            } else if !name.is_empty() {
                status.branch = Some(name.to_string());
            }
        } else if let Some(rest) = line.strip_prefix("# branch.oid ") {
            let sha = rest.trim();
            if sha != "(initial)" && sha.len() >= 7 {
                oid = Some(sha[..7].to_string());
            }
        } else if let Some(rest) = line.strip_prefix("# branch.ab ") {
            for part in rest.split_whitespace() {
                if let Some(a) = part.strip_prefix('+') {
                    status.ahead = a.parse().unwrap_or(0);
                } else if let Some(b) = part.strip_prefix('-') {
                    status.behind = b.parse().unwrap_or(0);
                }
            }
        } else if line.starts_with("1 ") || line.starts_with("2 ") {
            let mut fields = line.split_whitespace();
            let _kind = fields.next();
            if let Some(xy) = fields.next() {
                let bytes = xy.as_bytes();
                if bytes.first().is_some_and(|&c| c != b'.') {
                    status.staged += 1;
                }
                if bytes.get(1).is_some_and(|&c| c != b'.') {
                    status.unstaged += 1;
                }
            }
        } else if line.starts_with("u ") {
            status.conflicted += 1;
        } else if line.starts_with("? ") {
            status.untracked += 1;
        }
    }

    if status.detached && status.branch.is_none() {
        status.branch = oid.or_else(|| Some("HEAD".into()));
    }
    status.clean = status.staged == 0
        && status.unstaged == 0
        && status.untracked == 0
        && status.conflicted == 0;
    status
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_porcelain_v2_branch_and_counts() {
        let sample = "\
# branch.oid 1e73b948b59022d94366a582ba58d2eca1182ad5
# branch.head customize/rosepine
# branch.upstream origin/main
# branch.ab +3 -1
1 M. N... 100644 100644 100644 a b src/main.rs
1 .M N... 100644 100644 100644 a b src/lib.rs
1 MM N... 100644 100644 100644 a b src/App.tsx
2 R. N... 100644 100644 100644 a b R100 new.rs\told.rs
u UU N... 100644 100644 100644 100644 a b c conflict.rs
? untracked.txt
? notes.md
";
        let st = parse_porcelain_v2(sample);
        assert!(st.is_repo);
        assert_eq!(st.branch.as_deref(), Some("customize/rosepine"));
        assert!(!st.detached);
        assert_eq!(st.ahead, 3);
        assert_eq!(st.behind, 1);
        assert_eq!(st.staged, 3);
        assert_eq!(st.unstaged, 2);
        assert_eq!(st.conflicted, 1);
        assert_eq!(st.untracked, 2);
        assert!(!st.clean);
    }

    #[test]
    fn parses_detached_clean_repo() {
        let sample = "\
# branch.oid abcdef1234567890
# branch.head (detached)
";
        let st = parse_porcelain_v2(sample);
        assert!(st.is_repo);
        assert!(st.detached);
        assert_eq!(st.branch.as_deref(), Some("abcdef1"));
        assert!(st.clean);
    }
}
