//! The film mirror: a short summary of each film on this Mac's ledger, built for kun's `POST /api/machine/films`, so that a
//! teammate's voice on a Mac with no ledger can still answer. The shape is kun's `filmsBodySchema` (`films.ts`): `{ at, films }`,
//! at most 50 films and 32 KB. Only what the list and the gates already carry: no script text, no media, no local paths, no notes.

use std::fmt::Write;

use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};

pub(super) const FILMS_MAX: usize = 50;
/// kun answers 413 above 32 KB; a little room is left for the envelope.
pub(super) const BODY_MAX_BYTES: usize = 32 * 1024 - 256;
const CDN_PREFIX: &str = "https://cdn.databayt.org/";
/// The gates kun knows (`GATES` in `films.ts`).
const GATES: [&str; 4] = ["script", "look", "version", "publish"];

fn str_of<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty())
}

/// kun parses these with `Date.parse`; this is the ISO shape the ledger writes.
fn iso_ok(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() >= 10 && b[..4].iter().all(u8::is_ascii_digit) && b[4] == b'-' && b[5..7].iter().all(u8::is_ascii_digit) && b[7] == b'-' && b[8..10].iter().all(u8::is_ascii_digit)
}

/// Text for a summary: one line, no control characters.
fn flat(s: &str, max: usize) -> String {
    s.split(|c: char| c.is_whitespace() || c.is_control()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ").chars().take(max).collect()
}

/// The versions the list itself carries (none today): `{ id, shipped, url? }`, a link only when it is on the CDN.
fn versions_of(film: &Value) -> Vec<Value> {
    film.get("versions")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|v| {
            let id = str_of(v, "id")?;
            let shipped = v.get("shipped").and_then(Value::as_bool).unwrap_or_else(|| str_of(v, "status") == Some("shipped"));
            let mut out = Map::new();
            out.insert("id".into(), json!(flat(id, 120)));
            out.insert("shipped".into(), json!(shipped));
            if let Some(url) = str_of(v, "url").filter(|u| u.starts_with(CDN_PREFIX) && !u.contains(char::is_whitespace) && u.len() <= 300) {
                out.insert("url".into(), json!(url));
            }
            Some(Value::Object(out))
        })
        .take(30)
        .collect()
}

/// The open gates of one film, from `video-jobs.mjs gates --json` (`{ gates: [...] }` or the bare list), oldest first.
fn gates_of(gates: Option<&Value>, id: &str) -> Vec<Value> {
    let Some(list) = gates.map(|g| g.get("gates").unwrap_or(g)).and_then(Value::as_array) else { return Vec::new() };
    let mut found: Vec<(&str, &str)> = list
        .iter()
        .filter(|g| str_of(g, "id") == Some(id))
        .filter_map(|g| Some((str_of(g, "gate").filter(|n| GATES.contains(n))?, str_of(g, "since").filter(|s| iso_ok(s))?)))
        .collect();
    found.sort_by(|a, b| a.1.cmp(b.1));
    found.into_iter().take(8).map(|(gate, since)| json!({ "gate": gate, "since": since })).collect()
}

/// The summaries, newest first, at most 50 and under the body limit. A film with no usable id or time is left out.
#[must_use]
pub(super) fn films(raw: &Value, gates: Option<&Value>) -> Vec<Value> {
    let mut out: Vec<Value> = raw
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|f| {
            let id = str_of(f, "id").filter(|i| i.len() <= 120)?;
            let updated = ["updatedAt", "updated", "createdAt"].into_iter().find_map(|k| str_of(f, k).filter(|s| iso_ok(s)))?;
            let mut o = Map::new();
            o.insert("id".into(), json!(id));
            o.insert("brand".into(), json!(flat(str_of(f, "brand").unwrap_or_default(), 200)));
            // The film's type is the list's `category`.
            o.insert("type".into(), json!(flat(str_of(f, "category").unwrap_or_default(), 200)));
            if let Some(s) = str_of(f, "subject") {
                o.insert("subject".into(), json!(flat(s, 200)));
            }
            o.insert("title".into(), json!(flat(str_of(f, "title").unwrap_or(id), 200)));
            o.insert("status".into(), json!(flat(str_of(f, "status").unwrap_or_default(), 200)));
            o.insert("stage".into(), str_of(f, "next").map_or(Value::Null, |n| json!(flat(n, 200))));
            o.insert("gates".into(), Value::Array(gates_of(gates, id)));
            o.insert("versions".into(), Value::Array(versions_of(f)));
            o.insert("updatedAt".into(), json!(updated));
            Some(Value::Object(o))
        })
        .collect();
    out.sort_by(|a, b| b["updatedAt"].as_str().cmp(&a["updatedAt"].as_str()));
    out.truncate(FILMS_MAX);
    while serde_json::to_string(&out).map_or(0, |s| s.len()) > BODY_MAX_BYTES && out.pop().is_some() {}
    out
}

/// The content hash of the summaries (not of `at`): a push is made only when it changes.
#[must_use]
pub(super) fn digest(films: &[Value]) -> String {
    let bytes = serde_json::to_vec(films).unwrap_or_default();
    Sha256::digest(&bytes).iter().fold(String::new(), |mut hex, b| {
        let _ = write!(hex, "{b:02x}");
        hex
    })
}

/// The request body, with its digest; none when the Mac has no films (it sends nothing).
#[must_use]
pub(super) fn body(raw: &Value, gates: Option<&Value>, at: &str) -> Option<(String, String)> {
    let films = films(raw, gates);
    (!films.is_empty()).then(|| (digest(&films), json!({ "at": at, "films": films }).to_string()))
}

#[cfg(test)]
#[path = "mirror_test.rs"]
mod tests;
