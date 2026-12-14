//! The `now` note of a talk turn: what the video ledger on this Mac says, in one line of plain English, at most 600 bytes,
//! for kun's voice to answer "where is the intro film?". Built once when a conversation starts in the Video department
//! (`voice::talk::warm`); a turn never waits for it. No paths, no script text: titles and stage names only.

use super::{list::FilmSummary, queue::QueueRow};

/// What kun accepts (`NOW_MAX_BYTES` in kun's `films.ts`).
pub(super) const NOW_MAX_BYTES: usize = 600;
const TITLE_MAX: usize = 60;
const GATES_MAX: usize = 3;

/// A film that is still being made.
fn is_open(f: &FilmSummary) -> bool {
    !matches!(f.status.to_ascii_lowercase().as_str(), "shipped" | "published" | "done" | "archived" | "cancelled" | "canceled")
}

/// One line of words: control characters and path-like words out, runs of space collapsed, cut on a character.
fn clean(s: &str, max: usize) -> String {
    let words: Vec<&str> = s
        .split(|c: char| c.is_whitespace() || c.is_control())
        .filter(|w| !w.is_empty() && !w.starts_with(['/', '~', '.']) && !w.contains(['\\', '`']) && !w.contains("://"))
        .collect();
    words.join(" ").chars().take(max).collect::<String>().trim().to_owned()
}

fn plural(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

/// The note, or none when there is nothing to say (no open film and no gate). The parts, in order: the most recently updated
/// open film, the gates waiting (oldest first, three at most), the count of the other open films. A part that does not fit
/// is dropped, from the end.
#[must_use]
pub(super) fn note(films: &[FilmSummary], rows: &[QueueRow]) -> Option<String> {
    let open: Vec<&FilmSummary> = films.iter().filter(|f| is_open(f)).collect();
    // ISO times sort as text; the first of equals keeps the list's order.
    let newest = open.iter().copied().reduce(|best, f| if f.updated > best.updated { f } else { best });
    let mut parts: Vec<String> = Vec::new();
    if let Some(f) = newest {
        let mut p = format!("Open film: {} ({}).", clean(&f.title, TITLE_MAX), clean(&f.brand, 30));
        if let Some(next) = f.next.as_deref().map(|n| clean(n, 30)).filter(|n| !n.is_empty()) {
            p = format!("{p} Next stage: {next}.");
        }
        parts.push(p);
    }
    for r in rows.iter().filter(|r| r.kind == "gate" || r.kind == "series").take(GATES_MAX) {
        let days = r.days.map_or(String::new(), |d| format!(", {}", plural(usize::try_from(d).unwrap_or(0), "day", "days")));
        // A series row's title is already the whole sentence ("mkan listing series: script not signed … (7 films wait)").
        let what = if r.kind == "series" { clean(&r.title, 120) } else { format!("{}: {}", clean(&r.title, TITLE_MAX), clean(&r.stage, 30)) };
        parts.push(format!("Gate waiting: {what}{days}."));
    }
    let others = open.len().saturating_sub(usize::from(newest.is_some()));
    if others > 0 {
        parts.push(format!("{} open.", plural(others, "other film", "other films")));
    }
    let mut out = String::new();
    for p in parts {
        let joined = if out.is_empty() { p } else { format!("{out} {p}") };
        if joined.len() > NOW_MAX_BYTES {
            break;
        }
        out = joined;
    }
    (!out.is_empty()).then_some(out)
}

/// Reads the ledger and writes the note. None when this Mac has no ledger, no kun checkout or no films.
pub async fn build() -> Option<String> {
    let ledger = super::ledger::load("").await.ok()?;
    let login = crate::settings::load().map(|s| s.login).unwrap_or_default();
    let rows = super::queue::queue_rows(ledger.gates.as_ref(), &ledger.films, "", &login, None);
    note(&ledger.films, &rows)
}

#[cfg(test)]
#[path = "now_test.rs"]
mod tests;
