//! `edit`: swap one piece of text in a file the model has read.

use serde_json::{Value, json};

use super::{
    args::{opt_bool, req_str, tri},
    fsutil::{note_read, require_fresh, shown, write_atomic},
};
use crate::agent::{
    tool::{Tool, ToolCtx, ToolOutput, resolve},
    wire::BoxFut,
};

pub struct Edit;

impl Tool for Edit {
    fn name(&self) -> &'static str {
        "edit"
    }

    fn description(&self) -> &'static str {
        "Replace a piece of text in an existing file. Read the file first (an edit of a file you have not read, or that changed \
since, is refused). old_string must match the file exactly, spaces and indentation included, and must occur once, so \
include enough surrounding lines to pick the spot; or set replace_all to change every occurrence. The file's line endings \
are kept."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "file_path": {"type": "string", "description": "The file to change: an absolute path, or one relative to the working folder."},
                "old_string": {"type": "string", "description": "The text to find, exactly as it is in the file."},
                "new_string": {"type": "string", "description": "What to put there instead; must differ from old_string."},
                "replace_all": {"type": "boolean", "default": false, "description": "Change every occurrence instead of requiring exactly one."}
            },
            "required": ["file_path", "old_string", "new_string"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        false
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let raw = tri!(req_str(&input, "file_path"));
            let (old, new) = (tri!(req_str(&input, "old_string")), tri!(req_str(&input, "new_string")));
            let all = opt_bool(&input, "replace_all").unwrap_or(false);
            let path = resolve(ctx, raw);
            let name = shown(ctx, &path);
            if old.is_empty() {
                return ToolOutput::error("old_string is empty. To create a file or replace all of it, use the write tool.");
            }
            if old == new {
                return ToolOutput::error("old_string and new_string are the same, so there is nothing to change.");
            }
            let bytes = match tokio::fs::read(&path).await {
                Ok(b) => b,
                Err(e) => return ToolOutput::error(format!("cannot read {name}: {e}")),
            };
            tri!(require_fresh(ctx, &path).await);
            let Ok(text) = String::from_utf8(bytes) else {
                return ToolOutput::error(format!("{name} is not a UTF-8 text file."));
            };
            let (edited, n) = match apply(&text, old, new, all) {
                Ok(r) => r,
                Err(why) => return ToolOutput::error(format!("{why} (file: {name})")),
            };
            if let Err(e) = write_atomic(&path, edited.as_bytes()).await {
                return ToolOutput::error(format!("cannot write {name}: {e}"));
            }
            note_read(ctx, &path).await;
            ToolOutput::text(format!("Edited {name}: {n} replacement{}.", if n == 1 { "" } else { "s" }))
        })
    }
}

/// A file that mostly ends its lines with `\r\n`.
fn uses_crlf(text: &str) -> bool {
    let crlf = text.matches("\r\n").count();
    crlf > 0 && crlf * 2 >= text.matches('\n').count()
}

/// The edited text and how many places changed. The model writes `\n`; a file that uses `\r\n` is matched and
/// written back with `\r\n`.
///
/// # Errors
/// What went wrong, in words for the model: not found, or found more than once without `replace_all`.
pub fn apply(text: &str, old: &str, new: &str, all: bool) -> Result<(String, usize), String> {
    let crlf = uses_crlf(text);
    let lf = |s: &str| s.replace("\r\n", "\n");
    let (hay, old, new) = if crlf { (lf(text), lf(old), lf(new)) } else { (text.to_owned(), old.to_owned(), new.to_owned()) };
    let count = hay.matches(old.as_str()).count();
    if count == 0 {
        return Err("old_string was not found (0 matches). Check spaces, indentation and line breaks against a fresh read of the file".into());
    }
    if count > 1 && !all {
        return Err(format!("old_string was found {count} times, so the spot is not clear. Add surrounding lines to make it unique, or set replace_all to change every occurrence"));
    }
    let out = hay.replace(old.as_str(), &new);
    Ok((if crlf { out.replace('\n', "\r\n") } else { out }, count))
}
