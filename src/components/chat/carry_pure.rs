//! A Claude Code transcript as a budgeted handoff for another agent. Pure: text in, text out.
//!
//! The rule (modelled on T3 Code's portable handoffs): keep the person's ORIGINAL first request
//! verbatim, then the most recent turns, newest first, until the budget is spent, plus the short outcome
//! of each command. No reasoning, no tool-call JSON, no attachments. The text always ends with the path of
//! the full transcript, so the new agent can read what was left out.

use std::{collections::HashMap, fmt::Write as _};

use serde_json::Value;

/// The default budget, in estimated tokens.
pub(super) const DEFAULT_BUDGET: usize = 16_000;
/// The most bytes a handoff takes whatever the token count says: the driver refuses a prompt over 64 KiB,
/// and the run adds its own context lines around it.
pub(super) const MAX_BYTES: usize = 52 * 1024;
/// The original request takes at most this share of the budget (a pasted log must not starve the rest).
const FIRST_SHARE: usize = 2;
/// Fewest tokens worth cutting a long turn down to; below it the turn is left out.
const MIN_PIECE: usize = 120;
/// Lines of a command's output kept at each end.
const EDGE_LINES: usize = 3;
const LINE_CHARS: usize = 200;
const OUTCOME_BYTES: usize = 700;
const LABEL_CHARS: usize = 120;
/// Tokens kept back for the two small headings the handoff adds.
const RESERVE: usize = 40;

/// One thing worth carrying.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Item {
    User(String),
    Assistant(String),
    /// A command's short outcome: what ran, whether it failed, the first and last lines.
    Command(String),
    /// A file the agent changed.
    Changed(String),
}

/// The estimated cost of `text` in tokens: one per four ASCII bytes, one per byte of anything else. Rounds up,
/// so it errs high.
#[must_use]
pub(crate) fn tokens(text: &str) -> usize {
    let ascii = text.bytes().filter(u8::is_ascii).count();
    ascii.div_ceil(4) + (text.len() - ascii)
}

fn clip(text: &str, max_chars: usize) -> String {
    let one = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if one.chars().count() <= max_chars {
        return one;
    }
    let mut cut: String = one.chars().take(max_chars.saturating_sub(1)).collect();
    cut.push('…');
    cut
}

/// The text of a user line when the person typed it (not a meta line, side chain, or the CLI's wrapper).
fn typed(v: &Value) -> Option<String> {
    if v["isMeta"] == true || v["isSidechain"] == true {
        return None;
    }
    let raw = match &v["message"]["content"] {
        Value::String(s) => s.clone(),
        Value::Array(parts) => parts.iter().filter(|p| p["type"] == "text").filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("\n"),
        _ => return None,
    };
    let text = raw.trim();
    (!text.is_empty() && !text.starts_with('<') && !text.starts_with("[Request interrupted")).then(|| text.to_owned())
}

fn tool_result_text(content: &Value) -> String {
    match content {
        Value::String(s) => s.clone(),
        Value::Array(parts) => parts.iter().filter(|p| p["type"] == "text").filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    }
}

/// First and last lines of a command's output, each line cut, the whole under [`OUTCOME_BYTES`].
fn digest(output: &str) -> String {
    let lines: Vec<&str> = output.lines().map(str::trim_end).filter(|l| !l.trim().is_empty()).collect();
    let shown: Vec<String> = if lines.len() <= EDGE_LINES * 2 {
        lines.iter().map(|l| clip(l, LINE_CHARS)).collect()
    } else {
        let mut v: Vec<String> = lines[..EDGE_LINES].iter().map(|l| clip(l, LINE_CHARS)).collect();
        v.push(format!("… {} lines omitted …", lines.len() - EDGE_LINES * 2));
        v.extend(lines[lines.len() - EDGE_LINES..].iter().map(|l| clip(l, LINE_CHARS)));
        v
    };
    let mut out = String::new();
    for l in shown {
        if out.len() + l.len() + 3 > OUTCOME_BYTES {
            out.push_str("\n  …");
            break;
        }
        out.push_str("\n  ");
        out.push_str(&l);
    }
    out
}

/// What a tool call is called in the handoff: a command's head, or a file path.
fn label(input: &Value) -> String {
    ["command", "file_path", "path", "notebook_path"].iter().find_map(|k| input[*k].as_str()).map(|s| clip(s, LABEL_CHARS)).unwrap_or_default()
}

fn is_command(tool: &str) -> bool {
    matches!(tool, "Bash" | "bash" | "shell" | "Shell" | "BashOutput")
}

fn is_edit(tool: &str) -> bool {
    matches!(tool, "Edit" | "Write" | "MultiEdit" | "NotebookEdit")
}

/// Reads a transcript (one JSON object per line) into the items worth carrying, oldest first. Lines that do
/// not parse are skipped; reasoning, tool-call JSON and attachments never become items.
#[must_use]
pub(crate) fn parse(jsonl: &str) -> Vec<Item> {
    let mut items = Vec::new();
    // tool_use id -> (is a command, label)
    let mut calls: HashMap<String, (bool, String)> = HashMap::new();
    for line in jsonl.lines() {
        let Ok(v) = serde_json::from_str::<Value>(line) else { continue };
        if v["isSidechain"] == true {
            continue;
        }
        match v["type"].as_str() {
            Some("user") => {
                if let Some(text) = typed(&v) {
                    items.push(Item::User(text));
                    continue;
                }
                let Some(parts) = v["message"]["content"].as_array() else { continue };
                for p in parts.iter().filter(|p| p["type"] == "tool_result") {
                    let Some((true, what)) = p["tool_use_id"].as_str().and_then(|id| calls.get(id)) else { continue };
                    let status = if p["is_error"] == true { "failed" } else { "ok" };
                    let body = digest(&tool_result_text(&p["content"]));
                    items.push(Item::Command(format!("`{what}` {status}{body}")));
                }
            }
            Some("assistant") => {
                let Some(parts) = v["message"]["content"].as_array() else { continue };
                let said: Vec<&str> = parts.iter().filter(|p| p["type"] == "text").filter_map(|p| p["text"].as_str()).map(str::trim).filter(|t| !t.is_empty()).collect();
                if !said.is_empty() {
                    items.push(Item::Assistant(said.join("\n")));
                }
                for p in parts.iter().filter(|p| p["type"] == "tool_use") {
                    let name = p["name"].as_str().unwrap_or_default();
                    let what = label(&p["input"]);
                    if is_edit(name) && !what.is_empty() {
                        items.push(Item::Changed(what.clone()));
                    }
                    if let Some(id) = p["id"].as_str() {
                        calls.insert(id.to_owned(), (is_command(name), what));
                    }
                }
            }
            _ => {}
        }
    }
    items
}

fn render(item: &Item) -> String {
    match item {
        Item::User(t) => format!("Person: {t}"),
        Item::Assistant(t) => format!("Assistant: {t}"),
        Item::Command(t) => format!("Command {t}"),
        Item::Changed(p) => format!("Changed file: {p}"),
    }
}

/// `text` cut to at most `budget` tokens on a character boundary, with a mark when it was cut.
pub(crate) fn fit(text: &str, budget: usize) -> String {
    if tokens(text) <= budget {
        return text.to_owned();
    }
    let mark = " […cut]";
    let ends: Vec<usize> = text.char_indices().map(|(i, _)| i).collect();
    // The longest prefix that fits: the cost only grows with the prefix, so a binary search finds it.
    let (mut lo, mut hi) = (0, ends.len());
    while lo < hi {
        let mid = (lo + hi).div_ceil(2);
        if tokens(&text[..ends[mid.min(ends.len() - 1)]]) + tokens(mark) <= budget {
            lo = mid;
        } else {
            hi = mid - 1;
        }
    }
    let end = if lo == 0 { 0 } else { ends.get(lo).copied().unwrap_or(text.len()) };
    format!("{}{mark}", &text[..end])
}

/// The line that always ends a handoff.
#[must_use]
pub(super) fn path_line(path: &str) -> String {
    format!("Earlier history omitted; full transcript: {path}")
}

/// The framing the new agent reads first.
pub(super) const FRAME: &str = "You are continuing a conversation started on Claude Code, which hit its usage limit. Context follows; do not redo finished work. Reply with one short line saying you are ready: the person's next message follows.";

/// The handoff text for `items` (oldest first), within `budget` tokens (and [`MAX_BYTES`]), pointing at
/// `path`. The first request is kept verbatim (at most half the budget), then the newest items that fit;
/// whatever is left out is named by the last line. The result always carries the frame, the first request
/// and the path line; the budget covers the whole text.
#[must_use]
pub(super) fn handoff(items: &[Item], path: &str, budget: usize) -> String {
    handoff_with(FRAME, items, path, budget)
}

/// [`handoff`] under another framing `head` (the peers feature reads a session for a different agent).
#[must_use]
pub(crate) fn handoff_with(head: &str, items: &[Item], path: &str, budget: usize) -> String {
    let mut budget = budget;
    loop {
        let out = build(head, items, path, budget);
        if out.len() <= MAX_BYTES || budget <= MIN_PIECE {
            return out;
        }
        // Over the byte cap (mostly ASCII, where a token is four bytes): shrink the budget in proportion.
        budget = (budget * MAX_BYTES / out.len()).min(budget - 1);
    }
}

fn build(frame: &str, items: &[Item], path: &str, budget: usize) -> String {
    let head = format!("{frame}\n\n");
    let tail = format!("\n\n{}", path_line(path));
    let mut left = budget.saturating_sub(tokens(&head) + tokens(&tail) + RESERVE);
    let first = items.iter().position(|i| matches!(i, Item::User(_)));
    let mut first_block = String::new();
    if let Some(at) = first {
        let want = format!("Original request (verbatim):\n{}", render(&items[at]).trim_start_matches("Person: "));
        first_block = fit(&want, left / FIRST_SHARE);
        left = left.saturating_sub(tokens(&first_block) + 2);
    }
    // Newest first, contiguous: the first item that does not fit ends the walk (cut down when worth it).
    let mut kept: Vec<String> = Vec::new();
    let mut taken = 0;
    for (i, item) in items.iter().enumerate().rev() {
        if Some(i) == first {
            continue;
        }
        let block = render(item);
        let cost = tokens(&block) + 1;
        if cost <= left {
            left -= cost;
            kept.push(block);
            taken += 1;
            continue;
        }
        if left >= MIN_PIECE {
            kept.push(fit(&block, left - 1));
            taken += 1;
        }
        break;
    }
    kept.reverse();
    let total = items.len() - usize::from(first.is_some());
    let mut out = head;
    if !first_block.is_empty() {
        out.push_str(&first_block);
        out.push_str("\n\n");
    }
    if taken < total {
        let _ = write!(out, "[{} earlier items left out]\n\n", total - taken);
    }
    if !kept.is_empty() {
        out.push_str("Recent conversation, oldest first:\n");
        out.push_str(&kept.join("\n"));
    }
    out.push_str(&tail);
    out
}
