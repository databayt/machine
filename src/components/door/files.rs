use std::{
    path::{Path, PathBuf},
    time::SystemTime,
};

use super::{
    bus,
    config::{MAX_REQUEST_BYTES, STALE_AFTER},
    queries::{alive_text, stale_work},
    types::{Reply, Request},
    validation::{parse_request, request_stem},
};

pub(super) fn sub(dir: &Path, name: &str) -> PathBuf {
    dir.join(name)
}

/// Makes `in/`, `work/` and `out/`, owner-only on unix.
///
/// # Errors
/// When a folder cannot be made.
pub fn ensure_dirs(dir: &Path) -> std::io::Result<()> {
    for name in ["in", "work", "out"] {
        let path = sub(dir, name);
        std::fs::create_dir_all(&path)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt as _;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700))?;
        }
    }
    Ok(())
}

/// Claims `in/<stem>.json` by renaming it into `work/`. `Ok(false)` when it is already gone (another reader won).
///
/// # Errors
/// An I/O error other than the file being gone.
pub fn claim(dir: &Path, stem: &str) -> std::io::Result<bool> {
    match std::fs::rename(sub(dir, "in").join(format!("{stem}.json")), sub(dir, "work").join(format!("{stem}.json"))) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e),
    }
}

/// Writes `out/<id>.json` through a temporary file and a rename.
///
/// # Errors
/// When the file cannot be written.
pub fn write_out(dir: &Path, reply: &Reply) -> std::io::Result<()> {
    let text = serde_json::to_string(reply).map_err(std::io::Error::other)?;
    crate::brainstorm::seats::write_private(&sub(dir, "out").join(format!("{}.json", reply.id)), text.as_bytes())
}

/// Removes the claimed file once its answer is out.
pub(super) fn finish(dir: &Path, stem: &str) {
    let _ = std::fs::remove_file(sub(dir, "work").join(format!("{stem}.json")));
}

/// The `.json` files of `<dir>/<name>` with their modification times, oldest first.
pub(super) fn listing(dir: &Path, name: &str) -> Vec<(String, SystemTime)> {
    let mut rows: Vec<(String, SystemTime)> = std::fs::read_dir(sub(dir, name))
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter_map(|e| {
            let file = e.file_name().to_string_lossy().into_owned();
            let stem = request_stem(&file)?.to_owned();
            let modified = e.metadata().ok()?.modified().ok()?;
            Some((stem, modified))
        })
        .collect();
    rows.sort_by(|a, b| a.1.cmp(&b.1).then_with(|| a.0.cmp(&b.0)));
    rows
}

/// Start-up cleanup: every `work/` file older than [`STALE_AFTER`] gets an `interrupted` answer and goes.
#[must_use]
pub fn clean_stale(dir: &Path, now: SystemTime) -> usize {
    let files = listing(dir, "work");
    let stale = stale_work(&files, now, STALE_AFTER);
    for stem in &stale {
        let _ = write_out(dir, &Reply::failure(stem, "interrupted"));
        finish(dir, stem);
    }
    stale.len()
}

pub(super) fn read_request(dir: &Path, stem: &str, seats: &[String]) -> Result<Request, String> {
    let path = sub(dir, "work").join(format!("{stem}.json"));
    let meta = std::fs::metadata(&path).map_err(|e| format!("unreadable request: {e}"))?;
    if meta.len() > MAX_REQUEST_BYTES {
        return Err("the request is too large".to_owned());
    }
    let text = std::fs::read_to_string(&path).map_err(|e| format!("unreadable request: {e}"))?;
    parse_request(stem, &text, seats)
}

pub(super) fn write_alive(dir: &Path, now_ms: u64) {
    let _ = crate::brainstorm::seats::write_private(&sub(dir, "alive"), alive_text(std::process::id(), now_ms).as_bytes());
}

pub(super) fn now_ms() -> u64 {
    SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

pub(super) fn read_bus(dir: &Path, stem: &str) -> Result<bus::BusRequest, String> {
    let path = sub(dir, "work").join(format!("{stem}.json"));
    let meta = std::fs::metadata(&path).map_err(|e| format!("unreadable request: {e}"))?;
    if meta.len() > MAX_REQUEST_BYTES {
        return Err("the request is too large".to_owned());
    }
    bus::parse_bus(stem, &std::fs::read_to_string(&path).map_err(|e| format!("unreadable request: {e}"))?)
}
