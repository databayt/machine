//! Seat threads: one home chat's conversation on one seat, saved on this machine as
//! `~/.kun/machine/seat-threads/<id>.json` (written whole to a temp file, then renamed).

use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};

use super::types::{SeatThread, SeatThreadSummary, SeatTurn, WebError};

/// A thread file larger than this is not read (a damaged or foreign file).
const MAX_FILE_BYTES: u64 = 8 * 1024 * 1024;
const TITLE_CHARS: usize = 80;
/// One writer at a time: a thread is read, extended and written back.
static WRITE: Mutex<()> = Mutex::new(());

/// A thread id is the home chat's id: 1 to 80 characters of `[A-Za-z0-9_-]`, because it names a file.
#[must_use]
pub fn valid_thread_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// `<machine dir>/seat-threads`.
pub(super) fn dir() -> Result<PathBuf, WebError> {
    crate::pack::machine_dir().map(|d| d.join("seat-threads")).map_err(|e| WebError::Page(e.to_string()))
}

fn file(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{id}.json"))
}

/// The thread saved under `id`, when there is one that reads.
pub(super) fn load_in(dir: &Path, id: &str) -> Option<SeatThread> {
    if !valid_thread_id(id) {
        return None;
    }
    let path = file(dir, id);
    if fs::metadata(&path).ok()?.len() > MAX_FILE_BYTES {
        return None;
    }
    let mut thread: SeatThread = serde_json::from_str(&fs::read_to_string(path).ok()?).ok()?;
    id.clone_into(&mut thread.id);
    Some(thread)
}

fn save_in(dir: &Path, thread: &SeatThread) -> std::io::Result<()> {
    fs::create_dir_all(dir)?;
    let path = file(dir, &thread.id);
    let tmp = path.with_extension("json.tmp");
    let body = serde_json::to_vec(thread).map_err(std::io::Error::other)?;
    let mut opts = fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
    let mut f = opts.open(&tmp)?;
    f.write_all(&body)?;
    f.sync_all()?;
    fs::rename(&tmp, &path)
}

/// The first user turn, one line, at most 80 characters.
fn title_of(said: &str) -> String {
    said.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(TITLE_CHARS).collect()
}

/// Adds one finished exchange (the person's words, the seat's answer) to the thread, creating it on the first.
/// `url` replaces the stored address when given.
///
/// # Errors
/// When the folder or the file cannot be written.
pub(super) fn append_in(dir: &Path, id: &str, seat: &str, url: Option<&str>, said: &str, answer: &str, now: u64) -> std::io::Result<SeatThread> {
    let _one = WRITE.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let mut thread = load_in(dir, id).unwrap_or_else(|| SeatThread {
        id: id.to_owned(),
        seat: seat.to_owned(),
        url: None,
        title: title_of(said),
        updated: now,
        turns: Vec::new(),
    });
    if let Some(url) = url {
        thread.url = Some(url.to_owned());
    }
    thread.turns.push(SeatTurn { role: "user".into(), text: said.to_owned(), at: now });
    thread.turns.push(SeatTurn { role: "assistant".into(), text: answer.to_owned(), at: now });
    thread.updated = now;
    save_in(dir, &thread)?;
    Ok(thread)
}

/// Every saved thread without its turns, newest first.
pub(super) fn list_in(dir: &Path) -> Vec<SeatThreadSummary> {
    let Ok(rows) = fs::read_dir(dir) else { return Vec::new() };
    let mut out: Vec<SeatThreadSummary> = rows
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let id = name.strip_suffix(".json")?;
            let t = load_in(dir, id)?;
            Some(SeatThreadSummary { id: t.id, seat: t.seat, title: t.title, updated: t.updated, turns: u32::try_from(t.turns.len()).unwrap_or(u32::MAX) })
        })
        .collect();
    out.sort_by(|a, b| b.updated.cmp(&a.updated).then_with(|| a.id.cmp(&b.id)));
    out
}

/// True while the thread has no address and no turns (or does not exist): its next ask opens a new conversation.
pub(super) fn is_fresh_in(dir: &Path, id: &str) -> bool {
    load_in(dir, id).is_none_or(|t| t.url.is_none() && t.turns.is_empty())
}

/// Whether the thread is new: the first ask of it carries the brief. Blocking (reads the file).
#[must_use]
pub fn is_fresh(id: &str) -> bool {
    dir().map_or(true, |d| is_fresh_in(&d, id))
}
