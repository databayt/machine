use std::{path::{Path, PathBuf}, sync::Mutex, time::{SystemTime, UNIX_EPOCH}};

use super::{
    config::{GIT_TIMEOUT, MAX_OUTPUT, MIRROR},
    parse::{clip_tail, parse_behind, parse_head},
    run::git,
    types::{EngineError, EngineStatus, HealthReport, LiveState},
};

pub(super) static LAST_HEALTH: Mutex<Option<HealthReport>> = Mutex::new(None);

/// `KUN_DIR` or `~/kun`.
#[must_use]
pub fn kun_dir() -> PathBuf {
    env_or("KUN_DIR", || {
        dirs::home_dir().unwrap_or_default().join("kun")
    })
}

/// `CLAUDE_DIR` or `~/.claude`.
#[must_use]
pub fn claude_dir() -> PathBuf {
    env_or("CLAUDE_DIR", || {
        dirs::home_dir().unwrap_or_default().join(".claude")
    })
}

fn env_or(key: &str, fallback: impl FnOnce() -> PathBuf) -> PathBuf {
    match std::env::var_os(key) {
        Some(v) if !v.is_empty() => PathBuf::from(v),
        _ => fallback(),
    }
}

pub(super) fn now_secs() -> u32 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| u32::try_from(d.as_secs()).unwrap_or(u32::MAX))
}

fn last_health() -> Option<HealthReport> {
    LAST_HEALTH.lock().ok().and_then(|g| g.clone())
}

/// Reads the checkout's status. Fetches quietly first so `behind` is current; if that
/// fails (offline) the rest is still reported with a note.
///
/// # Errors
/// Only when git itself cannot be started; a missing checkout is reported in the value.
pub async fn read_status(dir: &Path) -> Result<EngineStatus, EngineError> {
    let mut status = EngineStatus {
        dir: dir.display().to_string(),
        exists: dir.join(".git").exists(),
        branch: None,
        sha: None,
        subject: None,
        behind: None,
        dirty: false,
        health: last_health(),
        note: None,
    };
    if !status.exists {
        status.note = Some(format!("no kun checkout at {}", status.dir));
        return Ok(status);
    }
    if let Ok(head) = git(dir, &["log", "-1", "--format=%h%x09%s"], GIT_TIMEOUT).await
        && let Some((sha, subject)) = parse_head(&head.text)
    {
        status.sha = Some(sha);
        status.subject = Some(subject);
    }
    if let Ok(b) = git(dir, &["rev-parse", "--abbrev-ref", "HEAD"], GIT_TIMEOUT).await
        && b.ok
    {
        status.branch = Some(b.text.trim().to_string());
    }
    if let Ok(s) = git(
        dir,
        &["status", "--porcelain", "--untracked-files=no"],
        GIT_TIMEOUT,
    )
    .await
    {
        status.dirty = s.ok && !s.text.trim().is_empty();
    }
    match git(dir, &["fetch", "--quiet"], GIT_TIMEOUT).await {
        Ok(f) if f.ok => {}
        Ok(f) => status.note = Some(format!("fetch failed: {}", f.text.trim())),
        Err(e) => status.note = Some(e.to_string()),
    }
    if let Ok(c) = git(dir, &["rev-list", "--count", "HEAD..@{u}"], GIT_TIMEOUT).await
        && c.ok
    {
        status.behind = parse_behind(&c.text);
    }
    Ok(status)
}

/// A mirror path that is safe to compare and touch: under `.agents/skills`, plain components only.
pub(super) fn mirror_rel(path: &str) -> Option<&str> {
    let rel = path.strip_prefix(MIRROR)?.strip_prefix('/')?;
    let plain = !rel.is_empty()
        && Path::new(rel)
            .components()
            .all(|c| matches!(c, std::path::Component::Normal(_)));
    plain.then_some(rel)
}

/// Whether both are plain files (no link, so nothing outside the clone is read) with the same bytes.
pub(super) fn same_bytes(a: &Path, b: &Path) -> bool {
    let plain = |p: &Path| std::fs::symlink_metadata(p).is_ok_and(|m| m.is_file());
    plain(a) && plain(b) && matches!((std::fs::read(a), std::fs::read(b)), (Ok(x), Ok(y)) if x == y)
}

/// Reads the live state file.
///
/// # Errors
/// If the file exists but cannot be read.
pub async fn read_state(claude: &Path) -> Result<LiveState, EngineError> {
    let path = claude.join("state/aware.md");
    let shown = path.display().to_string();
    match tokio::fs::read_to_string(&path).await {
        Ok(text) => Ok(LiveState {
            path: shown,
            exists: true,
            text: clip_tail(&text, MAX_OUTPUT),
        }),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(LiveState {
            path: shown,
            exists: false,
            text: String::new(),
        }),
        Err(e) => Err(EngineError::Read(shown, e)),
    }
}
