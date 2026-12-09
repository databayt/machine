//! The films of `produce list --json`, as the strip draws them: each row read tolerantly (a field kun adds or drops never
//! throws, it only leaves the part out), newest first. Moved from the page (`pure.ts`'s `parseList` and `slugOf`);
//! `films.fixture.json` holds what the page answered for each case.

use std::{cmp::Ordering, sync::LazyLock};

use regex::Regex;
use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

#[allow(clippy::unwrap_used)] // fixed patterns
static VERSION_TAIL: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)-v[0-9]+$").unwrap());
#[allow(clippy::unwrap_used)]
static FIRST_WORD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[a-z0-9]+-").unwrap());

/// One film of the list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "production/types.ts")]
pub struct FilmSummary {
    pub id: String,
    pub title: String,
    pub brand: String,
    pub slug: String,
    pub version: String,
    pub status: String,
    /// `updatedAt`, else `updated`, else `createdAt` (ISO), for the default pick.
    pub updated: String,
    pub next: Option<String>,
    pub focus: Vec<String>,
}

/// A non-blank string (as it is, not trimmed).
fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).filter(|s| !s.trim().is_empty()).map(str::to_owned)
}

/// `hogwarts-intro-introduction-v001` is `intro-introduction`: the id without its brand and version.
#[must_use]
pub fn slug_of(id: &str, brand: &str) -> String {
    let s = VERSION_TAIL.replace(id, "").into_owned();
    let s = match s.strip_prefix(&format!("{brand}-")).filter(|_| !brand.is_empty()) {
        Some(rest) => rest.to_owned(),
        None => FIRST_WORD.replace(&s, "").into_owned(),
    };
    if s.is_empty() { id.to_owned() } else { s }
}

/// How `localeCompare` orders ASCII text: punctuation, then digits, then letters without regard to case; at a tie a
/// lower-case letter comes before the same upper-case one.
fn collate(a: &str, b: &str) -> Ordering {
    const PUNCT: &str = " _-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$";
    let primary = |c: char| match PUNCT.find(c) {
        Some(i) => u32::try_from(i).unwrap_or(0),
        None if c.is_ascii_digit() => 100 + u32::from(c) - u32::from('0'),
        None => 1000 + u32::from(c.to_lowercase().next().unwrap_or(c)),
    };
    a.chars().map(primary).cmp(b.chars().map(primary)).then_with(|| b.chars().cmp(a.chars()))
}

/// The films of `produce list --json`; anything that is not a film is skipped. Newest first.
#[must_use]
pub fn parse_list(raw: &Value) -> Vec<FilmSummary> {
    let mut films: Vec<FilmSummary> = raw
        .as_array()
        .into_iter()
        .flatten()
        .filter(|r| r.is_object())
        .filter_map(|r| {
            let id = text(r, "id")?;
            let brand = text(r, "brand").unwrap_or_default();
            let slug = match (text(r, "category"), text(r, "subject")) {
                (Some(c), Some(s)) => format!("{c}-{s}"),
                _ => slug_of(&id, &brand),
            };
            let focus = r.get("focus").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect();
            Some(FilmSummary {
                title: text(r, "title").unwrap_or_else(|| id.clone()),
                version: text(r, "version").unwrap_or_default(),
                status: text(r, "status").unwrap_or_default(),
                updated: text(r, "updatedAt").or_else(|| text(r, "updated")).or_else(|| text(r, "createdAt")).unwrap_or_default(),
                next: text(r, "next"),
                focus,
                slug,
                brand,
                id,
            })
        })
        .collect();
    films.sort_by(|a, b| collate(&b.updated, &a.updated));
    films
}

#[cfg(test)]
#[path = "list_test.rs"]
mod tests;
