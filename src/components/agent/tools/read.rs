//! `read`: a text file with numbered lines, or an image handed to the model as a picture.

use std::{fmt::Write as _, path::Path};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::{Value, json};

use super::{
    args::{opt_usize, req_str, tri},
    fsutil::{note_read, shown},
};
use crate::agent::{
    model::ResultBlock,
    tool::{Tool, ToolCtx, ToolOutput, resolve},
    wire::BoxFut,
};

pub const DEFAULT_LIMIT: usize = 2000;
pub const LINE_CAP: usize = 2000;
const TEXT_MAX_BYTES: u64 = 32 * 1024 * 1024;
const IMAGE_MAX_BYTES: u64 = 8 * 1024 * 1024;

pub struct Read;

impl Tool for Read {
    fn name(&self) -> &'static str {
        "read"
    }

    fn description(&self) -> &'static str {
        "Open a file on this computer. Text comes back with each line numbered (number, a tab, the line), up to 2000 lines \
at a time; lines longer than 2000 characters are cut. For a long file pass offset (the first line, counting from 1) and \
limit (how many lines). Pictures (png, jpg, gif, webp) come back as an image you can look at. Binary files are refused. \
A file must be read here before it can be edited or overwritten."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "file_path": {"type": "string", "description": "The file to open: an absolute path, or one relative to the working folder."},
                "offset": {"type": "integer", "minimum": 0, "description": "The line to start from, counting from 1. Leave out to start at the top."},
                "limit": {"type": "integer", "exclusiveMinimum": 0, "description": "How many lines to return. Leave out for up to 2000."}
            },
            "required": ["file_path"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        true
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let raw = tri!(req_str(&input, "file_path"));
            let offset = opt_usize(&input, "offset").unwrap_or(1).max(1);
            let limit = opt_usize(&input, "limit").unwrap_or(DEFAULT_LIMIT).max(1);
            let path = resolve(ctx, raw);
            let name = shown(ctx, &path);
            let meta = match tokio::fs::metadata(&path).await {
                Ok(m) => m,
                Err(e) => return ToolOutput::error(format!("cannot read {name}: {e}")),
            };
            if meta.is_dir() {
                return ToolOutput::error(format!("{name} is a folder, not a file. Use the list tool to see what is inside."));
            }
            if let Some(media_type) = image_type(&path) {
                return read_image(ctx, &path, &name, media_type, meta.len()).await;
            }
            if meta.len() > TEXT_MAX_BYTES {
                return ToolOutput::error(format!("{name} is {} MB, too big to open; search it with grep instead.", meta.len() / (1024 * 1024)));
            }
            let bytes = match tokio::fs::read(&path).await {
                Ok(b) => b,
                Err(e) => return ToolOutput::error(format!("cannot read {name}: {e}")),
            };
            if bytes.iter().take(8192).any(|b| *b == 0) {
                return ToolOutput::error(format!("{name} is a binary file; it cannot be shown as text."));
            }
            note_read(ctx, &path).await;
            ToolOutput::text(numbered(&String::from_utf8_lossy(&bytes), offset, limit))
        })
    }
}

fn image_type(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        _ => None,
    }
}

async fn read_image(ctx: &ToolCtx, path: &Path, name: &str, media_type: &str, len: u64) -> ToolOutput {
    if len > IMAGE_MAX_BYTES {
        return ToolOutput::error(format!("{name} is larger than {} MB; open a smaller copy.", IMAGE_MAX_BYTES / (1024 * 1024)));
    }
    match tokio::fs::read(path).await {
        Ok(bytes) => {
            note_read(ctx, path).await;
            ToolOutput { content: vec![ResultBlock::Image { media_type: media_type.to_owned(), data: STANDARD.encode(bytes) }], is_error: false }
        }
        Err(e) => ToolOutput::error(format!("cannot read {name}: {e}")),
    }
}

/// `cat -n` style: a right-aligned line number, a tab, the line.
#[must_use]
pub fn numbered(text: &str, offset: usize, limit: usize) -> String {
    let lines: Vec<&str> = text.lines().collect();
    if lines.is_empty() {
        return "(the file is empty)".into();
    }
    if offset > lines.len() {
        return format!("(the file has {} lines; offset {offset} is past the end)", lines.len());
    }
    let mut out = String::new();
    for (i, line) in lines.iter().enumerate().skip(offset - 1).take(limit) {
        if line.chars().count() > LINE_CAP {
            let cut: String = line.chars().take(LINE_CAP).collect();
            let _ = writeln!(out, "{:>6}\t{cut} ... (line cut at {LINE_CAP} characters)", i + 1);
        } else {
            let _ = writeln!(out, "{:>6}\t{line}", i + 1);
        }
    }
    let shown_to = (offset - 1 + limit).min(lines.len());
    if shown_to < lines.len() {
        let _ = writeln!(out, "(showing lines {offset}-{shown_to} of {}; pass offset to see more)", lines.len());
    }
    out
}
