//! What one edit did to a file, as Claude Code reports it beside the result. For Rust alone: the ending card counts the lines
//! and can put them back.

use serde_json::Value;

/// One place an edit changed. `lines` start with `+`, `-`, a space, or `\` (no newline at the end of the file).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Hunk {
    /// The first line it has in the new file, from 1.
    pub start: usize,
    pub lines: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Did {
    /// A new file, with these words.
    Made(String),
    Changed(Vec<Hunk>),
    /// The result does not say what changed, so it cannot be undone.
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Edit {
    pub path: String,
    pub did: Did,
}

fn hunk(v: &Value) -> Option<Hunk> {
    let lines = v["lines"].as_array()?.iter().map(|l| l.as_str().map(str::to_owned)).collect::<Option<Vec<_>>>()?;
    Some(Hunk { start: usize::try_from(v["newStart"].as_u64()?).ok()?, lines })
}

/// The edit a result reports; none when the call was not an edit. Pure.
pub(super) fn edit_of(extra: &Value) -> Option<Edit> {
    let path = extra["filePath"].as_str().or_else(|| extra["notebook_path"].as_str())?.to_owned();
    // A read names its file too, but under `file`; only an edit has one of these.
    if extra["structuredPatch"].is_null() && extra["notebook_path"].is_null() {
        return None;
    }
    let hunks = extra["structuredPatch"].as_array().and_then(|p| p.iter().map(hunk).collect::<Option<Vec<_>>>()).unwrap_or_default();
    let did = match extra["content"].as_str() {
        Some(text) if extra["type"] == "create" => Did::Made(text.to_owned()),
        _ if hunks.is_empty() => Did::Unknown,
        _ => Did::Changed(hunks),
    };
    Some(Edit { path, did })
}
