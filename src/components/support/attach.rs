//! support/attach — the files the brain chose to send with a reply, read (never written) from the private verdict
//! `~/.cache/support/<school>/verdicts/<caseId>.json`. Only the kind, the slug and where the file or link is are shown: the verdict's
//! reply text, finding and reason stay in the file.

use std::{fs, path::Path};

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::{SupportError, parse::parse_json, send_parse::plain, valid_id};

/// The biggest verdict the app reads, in bytes.
const MAX_BYTES: u64 = 256 * 1024;

/// The most attachments one reply shows.
const MAX_ATTACH: usize = 8;

/// One file or link that goes with the reply.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub(super) struct Attachment {
    /// `video` or `guide`.
    pub kind: String,
    pub slug: String,
    /// The file's own name (never its folder).
    pub file: Option<String>,
    /// A `https` link.
    pub url: Option<String>,
}

/// The `attach` list of a verdict; anything that is not a known kind with a plain slug is left out.
#[must_use]
pub(super) fn parse_attachments(text: &str) -> Vec<Attachment> {
    let Some(v) = parse_json(text) else { return Vec::new() };
    v.get("attach")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|a| {
            let kind = a.get("kind")?.as_str().filter(|k| matches!(*k, "video" | "guide"))?.to_owned();
            let slug = a.get("slug")?.as_str().filter(|s| valid_id(s))?.to_owned();
            let file = a.get("path").and_then(Value::as_str).and_then(|p| Path::new(p).file_name()?.to_str()).and_then(|n| plain(n, 80));
            let url = a.get("url").and_then(Value::as_str).filter(|u| u.starts_with("https://") && u.len() <= 300 && !u.chars().any(|c| c.is_control() || c == ' ')).map(str::to_owned);
            Some(Attachment { kind, slug, file, url })
        })
        .take(MAX_ATTACH)
        .collect()
}

/// A case's attachments from its verdict file; none when there is no verdict (or it is too big or outside the support cache).
///
/// # Errors
/// `bad-input` for a school or case id that is not a plain name.
pub(super) fn attachments_in(school: &str, case_id: &str, home: &Path) -> Result<Vec<Attachment>, SupportError> {
    if !valid_id(school) || !valid_id(case_id) {
        return Err(SupportError::Bad("bad-input".to_owned()));
    }
    let file = home.join(".cache/support").join(school).join("verdicts").join(format!("{case_id}.json"));
    let (Ok(real), Ok(root)) = (file.canonicalize(), home.join(".cache/support").canonicalize()) else { return Ok(Vec::new()) };
    if !real.starts_with(root) {
        return Err(SupportError::Bad("bad-input".to_owned()));
    }
    Ok(match fs::metadata(&real) {
        Ok(m) if m.is_file() && m.len() <= MAX_BYTES => fs::read_to_string(real).map(|t| parse_attachments(&t)).unwrap_or_default(),
        _ => Vec::new(),
    })
}
