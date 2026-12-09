//! `glob`: find files by name pattern, newest first, honouring `.gitignore`.

use std::{
    path::{Path, PathBuf},
    time::SystemTime,
};

use globset::GlobBuilder;
use ignore::WalkBuilder;
use serde_json::{Value, json};

use super::{
    args::{opt_str, req_str, tri},
    fsutil::shown,
};
use crate::agent::{
    tool::{Tool, ToolCtx, ToolOutput, resolve},
    wire::BoxFut,
};

pub const CAP: usize = 1000;

pub struct Glob;

impl Tool for Glob {
    fn name(&self) -> &'static str {
        "glob"
    }

    fn description(&self) -> &'static str {
        "Find files whose path matches a pattern such as src/**/*.rs or **/*.{ts,tsx}. Patterns are matched against the path \
below the search folder. Files that .gitignore hides are skipped. The newest files come first, and at most 1000 are listed."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "pattern": {"type": "string", "description": "The pattern to match, for example **/*.rs."},
                "path": {"type": "string", "description": "The folder to search; the working folder when left out."}
            },
            "required": ["pattern"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        true
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let pattern = tri!(req_str(&input, "pattern")).to_owned();
            let root = opt_str(&input, "path").map_or_else(|| ctx.cwd.clone(), |p| resolve(ctx, p));
            if !root.is_dir() {
                return ToolOutput::error(format!("{} is not a folder.", shown(ctx, &root)));
            }
            let cancel = ctx.cancel.clone();
            let found = tokio::task::spawn_blocking(move || search(&root, &pattern, &cancel)).await;
            let (mut hits, total) = match found {
                Ok(Ok(r)) => r,
                Ok(Err(why)) => return ToolOutput::error(why),
                Err(e) => return ToolOutput::error(format!("the search stopped: {e}")),
            };
            if hits.is_empty() {
                return ToolOutput::text("No files matched.");
            }
            hits.truncate(CAP);
            let mut lines: Vec<String> = hits.iter().map(|(p, _)| shown(ctx, p)).collect();
            if total > CAP {
                lines.push(format!("(showing {CAP} of {total} files; narrow the pattern or the folder)"));
            }
            ToolOutput::text(lines.join("\n"))
        })
    }
}

type Hits = Vec<(PathBuf, SystemTime)>;

fn search(root: &Path, pattern: &str, cancel: &tokio::sync::watch::Receiver<bool>) -> Result<(Hits, usize), String> {
    let matcher = GlobBuilder::new(pattern).literal_separator(true).build().map_err(|e| format!("`{pattern}` is not a valid pattern: {e}"))?.compile_matcher();
    let walk = WalkBuilder::new(root).hidden(false).require_git(false).filter_entry(|e| e.file_name() != ".git").build();
    let mut hits: Hits = Vec::new();
    for entry in walk.flatten() {
        if *cancel.borrow() {
            return Err("interrupted".into());
        }
        if !entry.file_type().is_some_and(|t| t.is_file()) {
            continue;
        }
        let Ok(rel) = entry.path().strip_prefix(root) else { continue };
        if matcher.is_match(rel) {
            let when = entry.metadata().ok().and_then(|m| m.modified().ok()).unwrap_or(SystemTime::UNIX_EPOCH);
            hits.push((entry.path().to_path_buf(), when));
        }
    }
    let total = hits.len();
    hits.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    Ok((hits, total))
}
