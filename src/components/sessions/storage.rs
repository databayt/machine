use std::{
    fs, io,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use super::types::{File, Session, SessionsError};

/// One writer at a time inside the process; the rename keeps readers safe from half-files.
static LOCK: Mutex<()> = Mutex::new(());

pub(super) fn machine_dir() -> Result<PathBuf, SessionsError> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Ok(PathBuf::from(p).join("machine")),
        _ => dirs::home_dir()
            .map(|h| h.join(".kun/machine"))
            .ok_or(SessionsError::NoHome),
    }
}

pub(super) fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

pub(super) fn read(dir: &Path) -> Result<Vec<Session>, SessionsError> {
    match fs::read_to_string(dir.join("sessions.json")) {
        Ok(s) => serde_json::from_str::<File>(&s)
            .map(|f| f.sessions)
            .map_err(|e| SessionsError::Corrupt(e.to_string())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e.into()),
    }
}

pub(super) fn write(dir: &Path, sessions: Vec<Session>) -> Result<(), SessionsError> {
    fs::create_dir_all(dir)?;
    let json = serde_json::to_string_pretty(&File { sessions })
        .map_err(|e| SessionsError::Corrupt(e.to_string()))?;
    let tmp = dir.join("sessions.json.tmp");
    fs::write(&tmp, json)?;
    fs::rename(&tmp, dir.join("sessions.json"))?;
    Ok(())
}

pub(super) fn locked<T>(f: impl FnOnce() -> Result<T, SessionsError>) -> Result<T, SessionsError> {
    let _guard = LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    f()
}
