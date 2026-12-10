//! The sleep pass: a rule-based tidy of this computer's own facts (`~/.kun/memory/me`). It uses no model.
//!
//! In order: (1) the index is rebuilt from the files; (2) two open facts whose titles share at least 80% of their
//! words are one fact: the shorter is merged into the longer through [`write`](super::write::write)'s update path
//! and its file is closed in place, as a supersede closes one; (3) a fact that nobody pinned, rated 2 or less,
//! never recalled and older than 180 days gets `valid_to` (its file stays); (4) `me/MEMORY.md` is written again, one
//! line per live fact; (5) every action is appended to `sleep.log` as one JSON line. Only files in the `me` folder
//! are ever touched: imported and org facts are read-only. With `dry_run` nothing is written, and the report says
//! what would happen. When it runs by itself is in [`super::sleep_run`].

use std::{fs, io::Write as _, path::Path};

use serde::Serialize;
use ts_rs::TS;

use super::{
    MemoryError,
    actions::pin_in,
    files::{set_front, write_atomic, ymd},
    sources::Sources,
    store::{Store, locked},
    types::{Candidate, MemoryRow},
    write::{SAME_TITLE, overlap, write},
};

/// A fact this old (seconds) with no use is let go.
pub const EXPIRE_AFTER_SECS: i64 = 180 * 86_400;
/// The longest hook on an index line, in characters.
const HOOK: usize = 120;

/// One thing the pass did, or would do.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "action", rename_all = "camelCase")]
#[ts(export, export_to = "memory/types.ts", rename_all = "camelCase")]
pub enum Action {
    /// `from` was folded into `into` and closed.
    Merge { from: String, into: String },
    /// `slug` got a `valid_to`: nobody used it.
    Expire { slug: String },
    /// `me/MEMORY.md` was written with this many lines.
    Index { lines: usize },
}

/// What a pass did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "memory/types.ts", rename_all = "camelCase")]
pub struct SleepReport {
    pub dry_run: bool,
    /// How many facts the index held after step 1.
    pub reindexed: usize,
    pub actions: Vec<Action>,
}

/// The facts of this computer's own folder that are still open.
fn mine(store: &Store, me: &Path) -> Result<Vec<MemoryRow>, MemoryError> {
    let rows = store.list(Some("me"), false)?;
    Ok(rows.into_iter().filter(|r| r.source.as_deref().is_some_and(|s| Path::new(s).parent() == Some(me))).collect())
}

fn len(r: &MemoryRow) -> usize {
    r.body.chars().count()
}

/// The pairs `(loser, winner)` to merge: the longer body of two same-titled facts wins; the first of a tie is older.
fn merges(rows: &[MemoryRow]) -> Vec<(MemoryRow, MemoryRow)> {
    let mut order: Vec<&MemoryRow> = rows.iter().collect();
    order.sort_by(|a, b| len(b).cmp(&len(a)).then(a.id.cmp(&b.id)));
    let mut gone: Vec<i64> = Vec::new();
    let mut out = Vec::new();
    for (i, win) in order.iter().enumerate() {
        if gone.contains(&win.id) {
            continue;
        }
        for lose in &order[i + 1..] {
            if !gone.contains(&lose.id) && overlap(&win.title, &lose.title) >= SAME_TITLE {
                gone.push(lose.id);
                out.push(((*lose).clone(), (*win).clone()));
            }
        }
    }
    out
}

/// Folds `lose` into `win` and closes its file in place.
fn merge(store: &Store, me: &Path, lose: &MemoryRow, win: &MemoryRow, now: i64) -> Result<(), MemoryError> {
    let kind = if super::KINDS.contains(&lose.kind.as_str()) { lose.kind.clone() } else { "reference".to_owned() };
    // The loser is closed first, or its own hash would make the write a no-op. Same slug as the winner: the write finds
    // it and appends the loser's words as an update, or sees nothing new.
    store.close(lose.id, now, Some(win.id), None)?;
    let c = Candidate { title: lose.title.clone(), slug: win.slug.clone(), kind, body: lose.body.clone(), why: lose.why.clone(), how: lose.how.clone(), ..Candidate::default() };
    write(store, me, &c, now)?;
    if lose.pinned {
        pin_in(store, me, win.id, true)?;
    }
    let Some(path) = lose.source.as_deref().map(Path::new) else { return Ok(()) };
    let text = fs::read_to_string(path)?;
    write_atomic(path, &set_front(&set_front(&text, "valid_to", &now.to_string()), "superseded_by", &win.slug))?;
    Ok(())
}

/// Whether a fact is let go: not pinned, rated 2 or less, never used, and a file older than 180 days.
fn stale(r: &MemoryRow, now: i64) -> bool {
    !r.pinned && r.importance <= 2 && r.uses == 0 && r.valid_from < now - EXPIRE_AFTER_SECS
}

fn expire(store: &Store, r: &MemoryRow, now: i64) -> Result<(), MemoryError> {
    if let Some(path) = r.source.as_deref().map(Path::new) {
        let text = fs::read_to_string(path)?;
        write_atomic(path, &set_front(&text, "valid_to", &now.to_string()))?;
    }
    store.close(r.id, now, None, None)
}

/// A fact's one-line hook: its first line of text without markdown marks.
fn hook(body: &str) -> String {
    let line = body.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or_default();
    line.chars().filter(|c| !matches!(c, '*' | '_' | '`' | '#' | '>')).collect::<String>().trim().chars().take(HOOK).collect()
}

/// `MEMORY.md`: one line per live fact, pinned first, then by title.
#[must_use]
pub fn index_text(rows: &[MemoryRow]) -> String {
    // File times are not stable (an update rewrites a file, and some systems keep coarse clocks), so the order is by
    // pin, title and slug: the same facts always make the same index and a second pass has nothing to write.
    let mut rows: Vec<&MemoryRow> = rows.iter().collect();
    rows.sort_by(|a, b| b.pinned.cmp(&a.pinned).then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase())).then_with(|| a.slug.cmp(&b.slug)));
    rows.into_iter()
        .filter_map(|r| {
            let file = Path::new(r.source.as_deref()?).file_name()?.to_string_lossy().into_owned();
            let title = r.title.replace(['[', ']'], "");
            let hook = hook(&r.body);
            Some(if hook.is_empty() { format!("- [{title}]({file})\n") } else { format!("- [{title}]({file}) — {hook}\n") })
        })
        .collect()
}

fn rewrite_index(me: &Path, rows: &[MemoryRow]) -> Result<Option<usize>, MemoryError> {
    let path = me.join("MEMORY.md");
    let text = index_text(rows);
    if text.is_empty() && !path.exists() {
        return Ok(None);
    }
    if fs::read_to_string(&path).is_ok_and(|old| old == text) {
        return Ok(None);
    }
    write_atomic(&path, &text)?;
    Ok(Some(text.lines().count()))
}

fn log(dir: &Path, now: i64, actions: &[Action]) -> Result<(), MemoryError> {
    if actions.is_empty() {
        return Ok(());
    }
    fs::create_dir_all(dir)?;
    let mut file = fs::OpenOptions::new().create(true).append(true).open(dir.join("sleep.log"))?;
    for a in actions {
        let mut v = serde_json::to_value(a).map_err(|e| MemoryError::Store(e.to_string()))?;
        v["ts"] = serde_json::json!(now);
        v["date"] = serde_json::json!(ymd(now));
        writeln!(file, "{v}")?;
    }
    Ok(())
}

/// Runs the pass. `log_dir` is the memory root (`sleep.log` goes there).
///
/// # Errors
/// When a file or the index cannot be changed. Facts handled before the failure stay handled and are logged.
pub fn sleep(store: &mut Store, src: &Sources, log_dir: &Path, now: i64, dry_run: bool) -> Result<SleepReport, MemoryError> {
    let reindexed = store.reindex(src)?;
    let mut actions = Vec::new();
    let result = (|| {
        let rows = mine(store, &src.me)?;
        for (lose, win) in merges(&rows) {
            if !dry_run {
                merge(store, &src.me, &lose, &win, now)?;
            }
            actions.push(Action::Merge { from: lose.slug, into: win.slug });
        }
        let merged: Vec<String> = actions.iter().filter_map(|a| if let Action::Merge { from, .. } = a { Some(from.clone()) } else { None }).collect();
        for r in mine(store, &src.me)?.iter().filter(|r| stale(r, now) && !merged.contains(&r.slug)) {
            if !dry_run {
                expire(store, r, now)?;
            }
            actions.push(Action::Expire { slug: r.slug.clone() });
        }
        // After a dry run the files are as they were, so the index would be as it is.
        if !dry_run && let Some(lines) = rewrite_index(&src.me, &mine(store, &src.me)?)? {
            actions.push(Action::Index { lines });
        }
        Ok::<(), MemoryError>(())
    })();
    if !dry_run {
        log(log_dir, now, &actions)?;
    }
    result?;
    Ok(SleepReport { dry_run, reindexed, actions })
}

/// [`sleep`] under the writer lock, for the page and the schedule.
///
/// # Errors
/// As [`sleep`].
pub fn sleep_locked(root: &Path, now: i64, dry_run: bool) -> Result<SleepReport, MemoryError> {
    locked(|| sleep(&mut Store::open(root)?, &Sources::standard(root), root, now, dry_run))
}

#[cfg(test)]
#[path = "sleep_test.rs"]
mod tests;
