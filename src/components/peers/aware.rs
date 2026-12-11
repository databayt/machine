//! Awareness: a short note of the OTHER live sessions in the same repo, so parallel sessions on one checkout
//! do not collide. Given to a Claude-lane turn as `--append-system-prompt`; omitted when nobody else is live.

use super::{
    config::{NOTE_MAX, NOTE_PATHS, NOTE_SESSIONS, NOTE_TAIL_BYTES},
    scan::{self, Dirs},
    types::Peer,
};
use crate::{chat::carry_pure::{self, Item}, driver::DriverKind};

const TITLE_CHARS: usize = 40;
const PATH_CHARS: usize = 60;

/// One line of plain text: controls and runs of spaces collapsed, at most `max` characters, a cut marked with `…`.
fn line(s: &str, max: usize, keep_end: bool) -> String {
    let one = s.split(|c: char| c.is_control() || c.is_whitespace()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
    let n = one.chars().count();
    if n <= max {
        return one;
    }
    if keep_end {
        format!("…{}", one.chars().skip(n - (max - 1)).collect::<String>())
    } else {
        format!("{}…", one.chars().take(max - 1).collect::<String>())
    }
}

/// The last files the session's Edit and Write calls touched, newest first, at most [`NOTE_PATHS`].
fn touched(peer: &Peer) -> Vec<String> {
    let Some(text) = peer.transcript.as_deref().and_then(|p| scan::tail(std::path::Path::new(p), NOTE_TAIL_BYTES)) else { return Vec::new() };
    let mut out: Vec<String> = Vec::new();
    for item in carry_pure::parse(&text).into_iter().rev() {
        if let Item::Changed(p) = item {
            let p = line(&p, PATH_CHARS, true);
            if !out.contains(&p) {
                out.push(p);
            }
            if out.len() == NOTE_PATHS {
                break;
            }
        }
    }
    out
}

fn entry(peer: &Peer, now: u64) -> String {
    let mins = now.saturating_sub(peer.updated_at) / 60;
    let files = touched(peer);
    let last = if files.is_empty() { String::new() } else { format!(", last touched: {}", files.join(", ")) };
    format!("{} ({}, active {mins} min ago{last})", line(&peer.title, TITLE_CHARS, false), peer.lane)
}

/// The note for a turn in `repo`, naming the live sessions other than `own`; at most [`NOTE_MAX`] characters.
pub(super) fn note_in(dirs: &Dirs, repo: &str, own: Option<&str>, now: u64) -> Option<String> {
    let mut others: Vec<Peer> = scan::list(dirs, None, now)
        .into_iter()
        .filter(|p| p.live && own != Some(p.id.as_str()) && p.repo.as_deref().is_some_and(|r| r.eq_ignore_ascii_case(repo)))
        .take(NOTE_SESSIONS)
        .collect();
    others.sort_by_key(|p| std::cmp::Reverse(p.updated_at));
    let head = format!("Other live sessions in {}: ", line(repo, 40, false));
    let mut note = head.clone();
    for (i, p) in others.iter().enumerate() {
        let piece = entry(p, now);
        let sep = if i == 0 { "" } else { "; " };
        if note.chars().count() + sep.len() + piece.chars().count() > NOTE_MAX {
            if i == 0 {
                note.push_str(&line(&piece, NOTE_MAX - head.chars().count(), false));
            }
            break;
        }
        note.push_str(sep);
        note.push_str(&piece);
    }
    (note != head).then_some(note)
}

/// [`note_in`] on this computer's own folders. Blocking.
#[must_use]
pub fn awareness(repo: Option<&str>, own_session: Option<&str>) -> Option<String> {
    note_in(&Dirs::real()?, repo?, own_session, scan::now())
}

/// The `--append-system-prompt` pair for a Claude-lane turn in `repo`, or nothing: another agent takes no such
/// flag, and a turn with no repo or no other live session needs no note.
pub async fn awareness_flags(kind: DriverKind, repo: Option<String>, own_session: Option<String>) -> Vec<String> {
    if kind != DriverKind::Claude || repo.is_none() {
        return Vec::new();
    }
    let note = tokio::task::spawn_blocking(move || awareness(repo.as_deref(), own_session.as_deref())).await.ok().flatten();
    note.map(|n| vec!["--append-system-prompt".to_owned(), n]).unwrap_or_default()
}
