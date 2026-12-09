//! File helpers shared by `write` and `edit`: the read-before-write rule and the atomic write.

use std::{
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::SystemTime,
};

use crate::agent::tool::{ToolCtx, ToolOutput};

/// The path as the model should see it: relative to the run's folder when it lies inside.
#[must_use]
pub fn shown(ctx: &ToolCtx, path: &Path) -> String {
    path.strip_prefix(&ctx.cwd).map_or_else(|_| path.display().to_string(), slashed)
}

/// A relative path joined with `/` on every OS, so the model sees `src/lib.rs` on Windows too.
#[must_use]
pub fn slashed(rel: &Path) -> String {
    rel.components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/")
}

/// # Errors
/// The I/O error when the file's metadata cannot be read.
pub async fn mtime(path: &Path) -> std::io::Result<SystemTime> {
    tokio::fs::metadata(path).await?.modified()
}

/// The rule behind `write` (over an existing file) and `edit`: the file must have been read in this run and
/// must not have changed since.
///
/// # Errors
/// A `ToolOutput` error telling the model to read the file (again) first.
pub async fn require_fresh(ctx: &ToolCtx, path: &Path) -> Result<(), ToolOutput> {
    let name = shown(ctx, path);
    let Some(seen) = ctx.session.ledger.get(path) else {
        return Err(ToolOutput::error(format!("You have not read {name} in this session. Read it with the read tool first, then try again.")));
    };
    match mtime(path).await {
        Ok(now) if now == seen => Ok(()),
        Ok(_) => Err(ToolOutput::error(format!("{name} changed after you read it. Read it again with the read tool, then try again."))),
        Err(e) => Err(ToolOutput::error(format!("cannot check {name}: {e}"))),
    }
}

/// Notes the file's current modification time, so the next write or edit of it is allowed.
pub async fn note_read(ctx: &ToolCtx, path: &Path) {
    if let Ok(t) = mtime(path).await {
        ctx.session.ledger.record(path, t);
    }
}

static COUNTER: AtomicU64 = AtomicU64::new(0);

fn temp_beside(path: &Path) -> PathBuf {
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    path.with_file_name(format!(".{name}.kun-{}-{}.tmp", std::process::id(), COUNTER.fetch_add(1, Ordering::Relaxed)))
}

/// Writes through a temp file in the same folder and renames it over the target, so a crash never leaves half
/// a file. Missing folders are created; an existing file keeps its permissions.
///
/// # Errors
/// The I/O error of the step that failed (the temp file is removed).
pub async fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
        tokio::fs::create_dir_all(parent).await?;
    }
    let tmp = temp_beside(path);
    let result = async {
        tokio::fs::write(&tmp, bytes).await?;
        if let Ok(meta) = tokio::fs::metadata(path).await {
            let _ = tokio::fs::set_permissions(&tmp, meta.permissions()).await;
        }
        tokio::fs::rename(&tmp, path).await
    }
    .await;
    if result.is_err() {
        let _ = tokio::fs::remove_file(&tmp).await;
    }
    result
}
