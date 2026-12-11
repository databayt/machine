//! The machine block: what a new chat is told about this computer's setup, so it can help a newcomer get ready.
//!
//! Mirrors `gabriel::aware`: every value is untrusted text (a step's detail is a script's output), so each becomes one line
//! with control characters removed and its length capped, and whole lines are dropped from the end to fit. The block is
//! the header, at most ten fact lines and the instruction line, at most [`MAX_CHARS`] characters. A key or a token is
//! never a value here: a step about one says only that it is absent. Nothing is probed: the facts come from files
//! the setup screen already reads.

use std::fmt::Write as _;

use crate::setup::Snapshot;
use crate::setup::model::{CardHealth, CardLevel};

const HEADER: &str = "Machine state (for setup help; confirm before acting):";
/// The marker rules, always last and never dropped.
const INSTRUCTION: &str = "You help this person get their Kun machine fully configured. Ask what they want to do if unclear. To propose an action, end your reply with up to 3 markers like [[do:fix:<step-id>]], [[do:run]], [[do:heal]], [[do:update-app]], [[do:update-engine]], [[do:doctor]], [[do:open:<settings-route>]]. Never claim you ran anything.";
/// The header, ten facts and the instruction.
const MAX_LINES: usize = 12;
const MAX_CHARS: usize = 900;
const MAX_FAILING: usize = 5;
const MAX_NAMES: usize = 4;
const MAX_DETAIL: usize = 70;
const MAX_ID: usize = 40;

/// Words in a prompt that say the person is asking about setting up (English words whole, Arabic by substring).
const WORDS: [&str; 19] = [
    "setup", "install", "installing", "update", "updates", "config", "configure", "configuring", "fix", "error", "broken", "ready", "key", "keys", "login", "signin",
    "department", "installation", "errors",
];
const PHRASES: [&[&str]; 4] = [&["set", "up"], &["not", "working"], &["sign", "in"], &["log", "in"]];
const ARABIC: [&str; 10] = ["تحديث", "تثبيت", "إعداد", "اعداد", "ضبط", "مشكلة", "لا يعمل", "قسم", "مفتاح", "تسجيل الدخول"];

/// What the block is built from. Every part may be missing.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct MachineFacts {
    pub os: String,
    pub app_version: String,
    /// The cached update check's answer, or none when this computer has not checked.
    pub update: Option<String>,
    /// The engine checkout's sha and how far behind, when known without a fetch.
    pub engine: Option<String>,
    pub department: String,
    pub sub: Option<String>,
    pub cards: Vec<CardHealth>,
    pub failing: Vec<(String, String)>,
}

fn invisible(c: char) -> bool {
    matches!(c, '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{2064}' | '\u{2066}'..='\u{2069}' | '\u{FEFF}')
}

/// Free text for one line: credentials redacted, invisible and control characters gone, whitespace collapsed, at most `max` characters.
fn line_text(s: &str, max: usize) -> Option<String> {
    let (s, _) = crate::gate::redact::redact(s);
    let t = s
        .chars()
        .filter(|c| !invisible(*c))
        .collect::<String>()
        .split(|c: char| c.is_control() || c.is_whitespace())
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    if t.is_empty() {
        return None;
    }
    if t.chars().count() <= max {
        return Some(t);
    }
    let cut: String = t.chars().take(max.saturating_sub(1)).collect();
    Some(format!("{}…", cut.trim_end()))
}

/// A step or card id: letters, digits and `._-` only, else dropped.
fn safe_id(s: &str) -> Option<&str> {
    let s = s.trim();
    (!s.is_empty() && s.chars().count() <= MAX_ID && s.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))).then_some(s)
}

/// A step about a key, token, password or sign-in: its detail may hold the secret, so only its absence is said.
fn secretive(id: &str) -> bool {
    let id = id.to_ascii_lowercase();
    ["key", "token", "secret", "password", "cred", "login", "signin"].iter().any(|w| id.contains(w))
}

fn names(cards: &[CardHealth], level: CardLevel) -> String {
    let all: Vec<&str> = cards.iter().filter(|c| c.level == level).filter_map(|c| safe_id(&c.id)).collect();
    let shown = all.iter().take(MAX_NAMES).copied().collect::<Vec<_>>().join(", ");
    if all.len() > MAX_NAMES { format!("{shown}, +{}", all.len() - MAX_NAMES) } else { shown }
}

fn cards_line(cards: &[CardHealth]) -> Option<String> {
    if cards.is_empty() {
        return None;
    }
    let n = |l: CardLevel| cards.iter().filter(|c| c.level == l).count();
    let mut line = format!("- Readiness cards: {} green, {} orange, {} red, {} unknown.", n(CardLevel::Green), n(CardLevel::Orange), n(CardLevel::Red), n(CardLevel::Unknown));
    for (label, level) in [("Red", CardLevel::Red), ("Orange", CardLevel::Orange)] {
        let list = names(cards, level);
        if !list.is_empty() {
            let _ = write!(line, " {label}: {list}.");
        }
    }
    Some(line)
}

fn failing_line(id: &str, detail: &str) -> Option<String> {
    let id = safe_id(id)?;
    if secretive(id) {
        return Some(format!("- Failing step {id}: absent"));
    }
    Some(match line_text(detail, MAX_DETAIL) {
        Some(d) => format!("- Failing step {id}: {d}"),
        None => format!("- Failing step {id}"),
    })
}

/// The block for a new chat's prompt, or none when there is nothing to say. Pure.
#[must_use]
pub(super) fn render(f: &MachineFacts) -> Option<String> {
    let mut lines: Vec<String> = Vec::new();
    lines.extend(line_text(&f.os, 20).map(|os| format!("- OS: {os}")));
    let version = line_text(&f.app_version, 20);
    let update = f.update.as_deref().and_then(|u| line_text(u, 60)).unwrap_or_else(|| "unknown".to_owned());
    lines.extend(version.map(|v| format!("- Kun app {v}; update: {update}")));
    lines.extend(f.engine.as_deref().and_then(|e| line_text(e, 60)).map(|e| format!("- Engine checkout: {e}")));
    let dept = line_text(&f.department, 40).unwrap_or_else(|| "none yet".to_owned());
    lines.push(match f.sub.as_deref().and_then(|s| line_text(s, 40)) {
        Some(sub) => format!("- Department: {dept}, sub: {sub}"),
        None => format!("- Department: {dept}"),
    });
    lines.extend(cards_line(&f.cards));
    lines.extend(f.failing.iter().filter_map(|(id, d)| failing_line(id, d)).take(MAX_FAILING));
    lines.truncate(MAX_LINES - 2);
    let text = |lines: &[String]| std::iter::once(HEADER).chain(lines.iter().map(String::as_str)).chain(std::iter::once(INSTRUCTION)).collect::<Vec<_>>().join("\n");
    while !lines.is_empty() && text(&lines).chars().count() > MAX_CHARS {
        lines.pop();
    }
    (!lines.is_empty()).then(|| text(&lines))
}

/// Whether a prompt is about setting up the computer. Pure.
#[must_use]
pub(super) fn setup_intent(prompt: &str) -> bool {
    let lower = prompt.to_lowercase();
    if ARABIC.iter().any(|a| lower.contains(a)) {
        return true;
    }
    let words: Vec<&str> = lower.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    words.iter().any(|w| WORDS.contains(w)) || PHRASES.iter().any(|p| words.windows(p.len()).any(|w| w == *p))
}

/// Whether a new chat carries the block: the person is a newcomer, or the message is about setup. Pure.
#[must_use]
pub(super) fn wants_machine_block(prompt: &str, newcomer: bool) -> bool {
    newcomer || setup_intent(prompt)
}

/// A newcomer: some readiness card is red or orange, or the profile has no department yet. Pure.
#[must_use]
pub(super) fn newcomer(cards: &[CardHealth], department: &str) -> bool {
    department.trim().is_empty() || cards.iter().any(|c| matches!(c.level, CardLevel::Red | CardLevel::Orange))
}

/// The block lives only in a new chat that is not a web seat's (a seat is a public site: it never sees the machine). Pure.
#[must_use]
pub(super) const fn allowed(has_seat: bool, is_new: bool) -> bool {
    is_new && !has_seat
}

/// `up-to-date`, `available`, `staged`, `unknown`, or `failed (<why>)`.
fn update_line((state, error): (String, Option<String>)) -> String {
    match error {
        Some(e) => format!("{state} ({e})"),
        None => state,
    }
}

/// The facts of this computer, from the setup files and the profile. Blocking: reads files.
fn facts(department: &str, sub: Option<&str>, snap: Snapshot) -> MachineFacts {
    MachineFacts {
        os: crate::profile::current().map_or_else(|_| std::env::consts::OS.to_owned(), |r| r.profile.os),
        app_version: env!("CARGO_PKG_VERSION").to_owned(),
        // The app's update state from memory and the saved failure, never a network call. The engine
        // status needs a git fetch, so its line is left out.
        update: Some(update_line(crate::health::beat())),
        engine: None,
        department: department.to_owned(),
        sub: sub.map(str::to_owned),
        cards: snap.cards,
        failing: snap.failing,
    }
}

/// The block for this chat's first message, or none: the person is not a newcomer and did not ask about setup, or
/// nothing is known. Blocking work runs off the async thread.
pub(super) async fn block_for(prompt: &str, has_seat: bool, is_new: bool, department: &str, sub: Option<&str>) -> Option<String> {
    if !allowed(has_seat, is_new) {
        return None;
    }
    let (prompt, department, sub) = (prompt.to_owned(), department.to_owned(), sub.map(str::to_owned));
    tokio::task::spawn_blocking(move || {
        let snap = crate::setup::snapshot();
        wants_machine_block(&prompt, newcomer(&snap.cards, &department)).then(|| render(&facts(&department, sub.as_deref(), snap))).flatten()
    })
    .await
    .ok()
    .flatten()
}

#[cfg(test)]
#[path = "machine_aware_test.rs"]
mod tests;
