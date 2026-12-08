use std::path::{Path, PathBuf};

use super::{
    config::MAX_ADAPTER_BYTES,
    types::{Seat, SeatInfo, WebError},
    validation::{parse_index, valid_seat_id},
};

/// `<kun>/scripts/web/adapters`.
#[must_use]
pub fn adapters_dir(kun: &Path) -> PathBuf {
    kun.join("scripts/web/adapters")
}

/// Reads `index.json` from kun's adapters folder.
///
/// # Errors
/// [`WebError::NoIndex`] when kun has no index here or it is damaged.
pub fn load_index(dir: &Path) -> Result<Vec<Seat>, WebError> {
    let text = std::fs::read_to_string(dir.join("index.json")).map_err(|_| WebError::NoIndex)?;
    parse_index(&text)
}

pub(super) fn find_seat(dir: &Path, id: &str) -> Result<Seat, WebError> {
    if !valid_seat_id(id) {
        return Err(WebError::UnknownSeat(id.to_owned()));
    }
    load_index(dir)?
        .into_iter()
        .find(|s| s.id == id)
        .ok_or_else(|| WebError::UnknownSeat(id.to_owned()))
}

/// The adapter source of a seat, when kun ships one (a missing or oversized file is `None`).
pub(super) fn read_adapter(dir: &Path, id: &str) -> Option<String> {
    let path = dir.join(format!("{id}.js"));
    if std::fs::metadata(&path).ok()?.len() > MAX_ADAPTER_BYTES {
        return None;
    }
    std::fs::read_to_string(path).ok().filter(|s| !s.trim().is_empty())
}

/// The adapter source to re-inject when a page lost it; empty when kun has none.
pub(super) fn adapter_text(id: &str) -> String {
    read_adapter(&adapters_dir(&crate::engine::kun_dir()), id).unwrap_or_default()
}

/// The seats kun lists, with whether it ships each one's adapter. Nothing is opened: `open` is false.
/// Blocking (reads kun's folder). Empty when kun has no index here.
#[must_use]
pub fn seat_infos() -> Vec<SeatInfo> {
    let dir = adapters_dir(&crate::engine::kun_dir());
    load_index(&dir)
        .map(|rows| {
            rows.into_iter()
                .map(|s| SeatInfo { open: false, adapter: read_adapter(&dir, &s.id).is_some(), id: s.id, name: s.name, url: s.url })
                .collect()
        })
        .unwrap_or_default()
}

/// The ids of the seats kun lists (known to this app, adapter or not).
#[must_use]
pub fn known_seat_ids() -> Vec<String> {
    load_index(&adapters_dir(&crate::engine::kun_dir())).map(|rows| rows.into_iter().map(|s| s.id).collect()).unwrap_or_default()
}
