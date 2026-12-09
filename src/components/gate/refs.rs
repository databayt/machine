//! The references block a message carries and the refined text the model answers with.
//!
//! These are the page's `splitReferences`, `rowTitle`, `alreadyFormula` (chat/attach.ts, gate/pure.ts) and `parseRefined`
//! (chat/refine.ts), kept equal to them case by case in `refs.fixture.json`. The page keeps its own copies: the composer
//! reads them on every keystroke, where a round trip would be too slow.

use crate::intent::fold::{is_js_space, js_trim};

/// The heading of the references block the composer appends.
pub const REF_HEAD: &str = "مراجع / References:";

/// A message cut into the person's words and the references block after them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Refs {
    pub body: String,
    /// The `- title — ref` rows.
    pub rows: Vec<String>,
    /// The block as sent: `body + block` is the whole text.
    pub block: String,
}

/// The exact inverse of the composer's `withReferences`. None when there is no block, or nothing but a block.
#[must_use]
pub fn split_references(text: &str) -> Option<Refs> {
    let at = text.rfind(&format!("\n\n{REF_HEAD}\n"))?;
    let body = &text[..at];
    if js_trim(body).is_empty() {
        return None;
    }
    let block = &text[at..];
    let rows: Vec<String> = block.split('\n').skip(3).filter(|l| l.starts_with("- ")).map(str::to_owned).collect();
    if rows.is_empty() {
        return None;
    }
    Some(Refs { body: body.to_owned(), rows, block: block.to_owned() })
}

/// The title of one references row (`- title — ref`).
#[must_use]
pub fn row_title(row: &str) -> String {
    let t = row.strip_prefix("- ").unwrap_or(row);
    match t.find(" — ") {
        Some(k) if k > 0 => js_trim(&t[..k]).to_owned(),
        _ => js_trim(t).to_owned(),
    }
}

/// The JS line terminators (`^` and `$` of a multiline pattern stop at these).
const fn is_line_end(c: char) -> bool {
    matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}')
}

/// `/^\s*##\s*(Task|المهمة)\s*$/im` — a text that is already a filled formula (a line that is only a Task heading).
#[must_use]
pub fn already_formula(text: &str) -> bool {
    let mut starts = vec![0];
    starts.extend(text.char_indices().filter(|(_, c)| is_line_end(*c)).map(|(i, c)| i + c.len_utf8()));
    starts.into_iter().any(|at| heading_at(&text[at..]))
}

fn heading_at(s: &str) -> bool {
    let Some(s) = s.trim_start_matches(is_js_space).strip_prefix("##") else { return false };
    let s = s.trim_start_matches(is_js_space);
    let rest = if s.get(..4).is_some_and(|w| w.eq_ignore_ascii_case("task")) {
        &s[4..]
    } else if let Some(r) = s.strip_prefix("المهمة") {
        r
    } else {
        return false;
    };
    // `\s*$`: the white space after the word must reach the end of the text or hold a line end (`$` stops before one).
    rest.is_empty() || rest.trim_start_matches(is_js_space).is_empty() || rest.chars().take_while(|c| is_js_space(*c)).any(is_line_end)
}

/// One line of a refine answer: `route: <id>`, with the markdown the model may put around it.
fn route_of(line: &str) -> Option<String> {
    let s = line.trim_start_matches(is_js_space).trim_start_matches('*');
    let s = s.get(..5).filter(|w| w.eq_ignore_ascii_case("route")).map(|_| &s[5..])?;
    let s = s.trim_start_matches('*').trim_start_matches(is_js_space);
    let s = s.strip_prefix([':', '：'])?.trim_start_matches(is_js_space);
    let s = s.strip_prefix('`').unwrap_or(s);
    let id: String = s.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
    if id.is_empty() {
        return None;
    }
    let rest = &s[id.len()..];
    let rest = rest.strip_prefix('`').unwrap_or(rest);
    rest.trim_start_matches(is_js_space).is_empty().then(|| id.to_ascii_lowercase())
}

fn fenced(lines: &[&str]) -> bool {
    lines.first().is_some_and(|l| l.starts_with("```")) && lines.last().is_some_and(|l| js_trim(l) == "```")
}

fn unfence<'a>(lines: &'a [&'a str]) -> &'a [&'a str] {
    if fenced(lines) { lines.get(1..lines.len() - 1).unwrap_or(&[]) } else { lines }
}

/// Refine's reply as the brief and the route it recommends: a code fence is unwrapped, and the last `route: <id>` line is
/// stripped (kept only when it names one of `route_ids`).
#[must_use]
pub fn parse_refined(raw: &str, route_ids: &[String]) -> (String, Option<String>) {
    let all: Vec<&str> = js_trim(raw).split('\n').collect();
    let mut lines = unfence(&all).to_vec();
    let mut route = None;
    for i in (0..lines.len()).rev() {
        if let Some(id) = route_of(lines[i]) {
            route = route_ids.contains(&id).then_some(id);
            lines.remove(i);
            break;
        }
        if !js_trim(lines[i]).is_empty() {
            break;
        }
    }
    (js_trim(&unfence(&lines).join("\n")).to_owned(), route)
}
