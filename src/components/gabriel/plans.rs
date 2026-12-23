use std::{
    fs,
    io,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use super::{types::GabrielError, validation::valid_plan_id};

// ── saved plans ─────────────────────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize)]
pub(super) struct Saved {
    pub(super) ask: String,
    pub(super) repo: Option<String>,
    pub(super) raw: Value,
}

pub(super) fn plans_dir() -> Result<PathBuf, GabrielError> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Ok(PathBuf::from(p).join("machine/plans")),
        _ => dirs::home_dir().map(|h| h.join(".kun/machine/plans")).ok_or(GabrielError::NoHome),
    }
}

static COUNTER: AtomicU64 = AtomicU64::new(0);

/// 16 hex characters: a hash of the clock, the process and a counter. An id names a file, it is not a secret.
pub(super) fn new_id() -> String {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let mut h = Sha256::new();
    h.update(nanos.to_le_bytes());
    h.update(std::process::id().to_le_bytes());
    h.update(COUNTER.fetch_add(1, Ordering::Relaxed).to_le_bytes());
    h.finalize().iter().take(8).map(|b| hex(*b)).collect()
}

fn hex(b: u8) -> String {
    const D: &[u8; 16] = b"0123456789abcdef";
    [D[usize::from(b >> 4)], D[usize::from(b & 15)]].iter().map(|c| char::from(*c)).collect()
}

pub(super) fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), GabrielError> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

/// Saves the preview's exact steps; returns the id.
pub(crate) fn save_plan(dir: &Path, ask: &str, repo: Option<&str>, raw: Value) -> Result<String, GabrielError> {
    fs::create_dir_all(dir)?;
    let id = new_id();
    let saved = Saved { ask: ask.to_owned(), repo: repo.map(str::to_owned), raw };
    save_over(dir, &id, &saved)?;
    Ok(id)
}

/// Writes a plan under an id it already has.
pub(super) fn save_over(dir: &Path, id: &str, saved: &Saved) -> Result<(), GabrielError> {
    let json = serde_json::to_vec_pretty(saved).map_err(|e| GabrielError::Parse(e.to_string()))?;
    write_atomic(&dir.join(format!("{id}.json")), &json)
}

pub(super) fn load_plan(dir: &Path, id: &str) -> Result<Saved, GabrielError> {
    if !valid_plan_id(id) {
        return Err(GabrielError::BadId);
    }
    match fs::read_to_string(dir.join(format!("{id}.json"))) {
        Ok(s) => serde_json::from_str(&s).map_err(|e| GabrielError::Parse(e.to_string())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Err(GabrielError::NoPlan),
        Err(e) => Err(e.into()),
    }
}
