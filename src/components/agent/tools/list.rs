//! `list`: the entries of one folder.

use std::fmt::Write as _;

use serde_json::{Value, json};

use super::args::opt_str;
use crate::agent::{
    tool::{Tool, ToolCtx, ToolOutput, resolve},
    wire::BoxFut,
};

const LIST_CAP: usize = 500;

pub struct List;

impl Tool for List {
    fn name(&self) -> &'static str {
        "list"
    }

    fn description(&self) -> &'static str {
        "Name what is inside one folder, a line per entry; folders end with a slash. It does not go into subfolders (use glob for that)."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {"dir": {"type": "string", "description": "The folder to look in; the working folder when left out."}},
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        true
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let dir = opt_str(&input, "dir").unwrap_or(".");
            let mut rd = match tokio::fs::read_dir(resolve(ctx, dir)).await {
                Ok(rd) => rd,
                Err(e) => return ToolOutput::error(format!("cannot list {dir}: {e}")),
            };
            let mut names = Vec::new();
            while let Ok(Some(e)) = rd.next_entry().await {
                let slash = if e.file_type().await.is_ok_and(|t| t.is_dir()) { "/" } else { "" };
                names.push(format!("{}{slash}", e.file_name().to_string_lossy()));
            }
            names.sort();
            let total = names.len();
            if total == 0 {
                return ToolOutput::text("(empty folder)");
            }
            names.truncate(LIST_CAP);
            let mut out = names.join("\n");
            if total > LIST_CAP {
                let _ = write!(out, "\n(showing {LIST_CAP} of {total} entries)");
            }
            ToolOutput::text(out)
        })
    }
}
