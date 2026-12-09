//! `write`: create a file, or replace one the model has read.

use serde_json::{Value, json};

use super::{
    args::{req_str, tri},
    fsutil::{note_read, require_fresh, shown, write_atomic},
};
use crate::agent::{
    tool::{Tool, ToolCtx, ToolOutput, resolve},
    wire::BoxFut,
};

pub struct Write;

impl Tool for Write {
    fn name(&self) -> &'static str {
        "write"
    }

    fn description(&self) -> &'static str {
        "Save text as a whole file. A new file is simply created (missing folders too). To replace a file that already exists \
you must have read it in this session and it must not have changed since; otherwise the call is refused. To change a few \
lines of an existing file, use edit instead."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "file_path": {"type": "string", "description": "Where to save: an absolute path, or one relative to the working folder."},
                "content": {"type": "string", "description": "The complete text of the file."}
            },
            "required": ["file_path", "content"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        false
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let raw = tri!(req_str(&input, "file_path"));
            let content = tri!(req_str(&input, "content"));
            let path = resolve(ctx, raw);
            let name = shown(ctx, &path);
            let existed = match tokio::fs::metadata(&path).await {
                Ok(m) if m.is_dir() => return ToolOutput::error(format!("{name} is a folder; give a file path.")),
                Ok(_) => true,
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => false,
                Err(e) => return ToolOutput::error(format!("cannot check {name}: {e}")),
            };
            if existed {
                tri!(require_fresh(ctx, &path).await);
            }
            if let Err(e) = write_atomic(&path, content.as_bytes()).await {
                return ToolOutput::error(format!("cannot write {name}: {e}"));
            }
            note_read(ctx, &path).await;
            let verb = if existed { "Replaced" } else { "Created" };
            ToolOutput::text(format!("{verb} {name} ({} bytes).", content.len()))
        })
    }
}
