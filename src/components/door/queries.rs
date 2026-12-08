use std::{
    ffi::OsString,
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

use super::{
    config::BUS_VERSION,
    types::{Alive, Reply},
};
use crate::driver::Event;

/// The spool folder: `KUN_DOOR_DIR` when set and not empty, else `<machine dir>/door`.
#[must_use]
pub fn resolve_dir(env: Option<OsString>, machine: &Path) -> PathBuf {
    match env {
        Some(v) if !v.is_empty() => PathBuf::from(v),
        _ => machine.join("door"),
    }
}

pub(super) fn door_dir() -> Option<PathBuf> {
    let machine = crate::pack::machine_dir().ok()?;
    Some(resolve_dir(std::env::var_os("KUN_DOOR_DIR"), &machine))
}

/// The `alive` file's text for this process at `at_ms` (epoch milliseconds).
#[must_use]
pub fn alive_text(pid: u32, at_ms: u64) -> String {
    serde_json::to_string(&Alive { pid, at: at_ms, bus: BUS_VERSION }).unwrap_or_default()
}

/// What a run's events came to: the final answer, or why there was none. The last `Done` result wins, else
/// the last text; an `Error` event (its `login:` / `limit:` prefix kept) fails the request.
#[must_use]
pub fn reply_from(id: &str, events: &[Event]) -> Reply {
    let mut text: Option<String> = None;
    for e in events {
        match e {
            Event::Error { message } => return Reply::failure(id, message.clone()),
            Event::Text { text: t } => text = Some(t.clone()),
            Event::Done { ok, result, .. } => {
                if let Some(r) = result {
                    text = Some(r.clone());
                }
                if !ok {
                    return Reply::failure(id, text.unwrap_or_else(|| "the seat did not finish".to_owned()));
                }
            }
            _ => {}
        }
    }
    text.filter(|t| !t.trim().is_empty()).map_or_else(|| Reply::failure(id, "the seat gave no answer"), |t| Reply::answer(id, t))
}

/// The `work/` files whose age at `now` is over `max`, and so were cut off by a quit.
#[must_use]
pub fn stale_work(files: &[(String, SystemTime)], now: SystemTime, max: Duration) -> Vec<String> {
    files
        .iter()
        .filter(|(_, modified)| now.duration_since(*modified).is_ok_and(|age| age > max))
        .map(|(name, _)| name.clone())
        .collect()
}
