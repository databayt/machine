//! The working-memory block of a new chat: pinned facts first, then what the first message recalls. Same hygiene as
//! `gabriel::aware`: every fact is untrusted text (a file anyone may have edited), so each becomes one line with
//! invisible and control characters removed and its length capped, the block has a line and a character cap, and it
//! says it is to be confirmed before it is acted on. Whole lines are dropped from the end to fit.

use std::path::Path;

use super::{
    files::now,
    recall::{eligible, recall},
    sources::{Sources, memory_root},
    store::Store,
    types::MemoryRow,
};

/// The first line of the block.
pub const HEADER: &str = "Memory (from this computer; confirm before acting on it):";
/// The header plus at most seven lines.
pub const MAX_LINES: usize = 8;
/// The longest block, in characters.
pub const MAX_CHARS: usize = 900;
const MAX_TITLE: usize = 60;
const MAX_HOOK: usize = 140;

/// Characters that draw nothing or reorder what is drawn.
fn invisible(c: char) -> bool {
    matches!(c, '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{2064}' | '\u{2066}'..='\u{2069}' | '\u{FEFF}')
}

/// One line of free text: invisible and control characters gone, whitespace collapsed, at most `max` characters.
fn clean(s: &str, max: usize) -> String {
    let t = s.chars().filter(|c| !invisible(*c)).collect::<String>().split(|c: char| c.is_control() || c.is_whitespace()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
    if t.chars().count() <= max {
        return t;
    }
    let cut: String = t.chars().take(max.saturating_sub(1)).collect();
    format!("{}…", cut.trim_end())
}

/// The first sentence of the first line of prose in a body (markdown marks removed).
#[must_use]
pub fn first_sentence(body: &str) -> String {
    let line = body.lines().map(str::trim).find(|l| !l.is_empty() && !l.starts_with('#') && *l != "---").unwrap_or_default();
    let plain: String = line.chars().filter(|c| !matches!(c, '*' | '`' | '_')).collect();
    let end = plain.char_indices().find(|&(i, c)| matches!(c, '.' | '!' | '?' | '؟' | '。') && plain[i + c.len_utf8()..].chars().next().is_none_or(char::is_whitespace)).map(|(i, c)| i + c.len_utf8());
    clean(end.map_or(plain.as_str(), |e| &plain[..e]), MAX_HOOK)
}

/// The block for these facts, in the order given; `None` when no line is left.
#[must_use]
pub fn render(rows: &[MemoryRow]) -> Option<String> {
    let mut out = String::from(HEADER);
    let mut seen: Vec<i64> = Vec::new();
    let mut lines = 1;
    for row in rows {
        if lines >= MAX_LINES || seen.contains(&row.id) {
            continue;
        }
        let title = clean(&row.title, MAX_TITLE);
        let hook = first_sentence(&row.body);
        let line = match (title.is_empty(), hook.is_empty()) {
            (true, true) => continue,
            (false, true) => format!("- {title}"),
            (true, false) => format!("- {hook}"),
            (false, false) => format!("- {title} — {hook}"),
        };
        if out.chars().count() + 1 + line.chars().count() > MAX_CHARS {
            continue;
        }
        out.push('\n');
        out.push_str(&line);
        seen.push(row.id);
        lines += 1;
    }
    (lines > 1).then_some(out)
}

/// The block for a new chat whose first message is `first`: pinned facts, then the best recall. Reads the files when
/// the index is still empty. Any failure is no block: a chat never waits on its memory.
#[must_use]
pub fn block_in(root: &Path, src: &Sources, first: &str, dept: Option<&str>, at: i64) -> Option<String> {
    let mut store = Store::open(root).ok()?;
    if store.count().ok()? == 0 {
        store.reindex(src).ok()?;
    }
    let mut rows: Vec<MemoryRow> = store.list(None, false).ok()?.into_iter().filter(|r| r.pinned && eligible(r, &[], dept)).collect();
    rows.extend(recall(&store, first, &[], dept, MAX_LINES, at).ok()?.into_iter().map(|r| r.row));
    render(&rows)
}

/// [`block_in`] over the usual folders. Blocking: call it from a blocking task.
#[must_use]
pub fn block(first: &str, dept: Option<&str>) -> Option<String> {
    let root = memory_root()?;
    let src = Sources::standard(&root);
    block_in(&root, &src, first, dept, now())
}

#[cfg(test)]
#[path = "inject_test.rs"]
mod tests;
