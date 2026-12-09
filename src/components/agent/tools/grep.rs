//! `grep`: search file contents with ripgrep's own libraries.

use std::{
    fmt::Write as _,
    io,
    path::{Path, PathBuf},
    time::SystemTime,
};

use grep_regex::RegexMatcherBuilder;
use grep_searcher::{BinaryDetection, Searcher, SearcherBuilder, Sink, SinkContext, SinkContextKind, SinkMatch};
use ignore::{WalkBuilder, overrides::OverrideBuilder, types::TypesBuilder};
use serde_json::{Value, json};

use super::{
    args::{opt_bool, opt_str, opt_usize, req_str, tri},
    fsutil::{shown, slashed},
};
use crate::agent::{
    tool::{Tool, ToolCtx, ToolOutput, resolve},
    wire::BoxFut,
};

const DEFAULT_HEAD: usize = 250;
const CHAR_CAP: usize = 30_000;

pub struct Grep;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode {
    Content,
    Files,
    Count,
}

struct Opts {
    pattern: String,
    root: PathBuf,
    glob: Option<String>,
    kind: Option<String>,
    mode: Mode,
    insensitive: bool,
    numbers: bool,
    before: usize,
    after: usize,
    multiline: bool,
    head: usize,
}

impl Tool for Grep {
    fn name(&self) -> &'static str {
        "grep"
    }

    fn description(&self) -> &'static str {
        "Search inside files for a regular expression (Rust regex syntax), skipping files that .gitignore hides and binary files. \
output_mode says what comes back: files_with_matches (the default) lists the files, count gives a match count per file, \
content shows the matching lines, optionally with surrounding lines (-A after, -B before, -C both) and line numbers. \
glob and type narrow which files are searched. Use multiline when a pattern must span line breaks."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "pattern": {"type": "string", "description": "The regular expression to look for."},
                "path": {"type": "string", "description": "A file or folder to search; the working folder when left out."},
                "glob": {"type": "string", "description": "Only search files whose name matches, for example *.rs or **/*.{ts,tsx}."},
                "type": {"type": "string", "description": "Only search one kind of file, such as rust, js, py, go, md, json."},
                "output_mode": {"type": "string", "enum": ["content", "files_with_matches", "count"], "description": "What to return. Defaults to files_with_matches."},
                "-i": {"type": "boolean", "description": "Ignore upper and lower case."},
                "-n": {"type": "boolean", "description": "Show line numbers in content mode. On by default."},
                "-A": {"type": "integer", "minimum": 0, "description": "Lines to show after each match (content mode)."},
                "-B": {"type": "integer", "minimum": 0, "description": "Lines to show before each match (content mode)."},
                "-C": {"type": "integer", "minimum": 0, "description": "Lines to show both before and after each match (content mode)."},
                "multiline": {"type": "boolean", "description": "Let a match run over several lines, and let . match a line break."},
                "head_limit": {"type": "integer", "minimum": 1, "description": "Return only the first N lines or files. Defaults to 250."}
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
            let o = tri!(parse(ctx, &input));
            let cancel = ctx.cancel.clone();
            let base = ctx.cwd.clone();
            match tokio::task::spawn_blocking(move || search(&o, &base, &cancel)).await {
                Ok(Ok(text)) => ToolOutput::text(text),
                Ok(Err(why)) => ToolOutput::error(why),
                Err(e) => ToolOutput::error(format!("the search stopped: {e}")),
            }
        })
    }
}

fn parse(ctx: &ToolCtx, input: &Value) -> Result<Opts, ToolOutput> {
    let mode = match opt_str(input, "output_mode").unwrap_or("files_with_matches") {
        "content" => Mode::Content,
        "files_with_matches" => Mode::Files,
        "count" => Mode::Count,
        other => return Err(ToolOutput::error(format!("output_mode `{other}` is not one of content, files_with_matches, count."))),
    };
    let both = opt_usize(input, "-C").or_else(|| opt_usize(input, "context")).unwrap_or(0);
    let root = opt_str(input, "path").map_or_else(|| ctx.cwd.clone(), |p| resolve(ctx, p));
    if !root.exists() {
        return Err(ToolOutput::error(format!("{} does not exist.", shown(ctx, &root))));
    }
    Ok(Opts {
        pattern: req_str(input, "pattern")?.to_owned(),
        root,
        glob: opt_str(input, "glob").map(str::to_owned),
        kind: opt_str(input, "type").map(str::to_owned),
        mode,
        insensitive: opt_bool(input, "-i").unwrap_or(false),
        numbers: opt_bool(input, "-n").unwrap_or(true),
        before: opt_usize(input, "-B").unwrap_or(both),
        after: opt_usize(input, "-A").unwrap_or(both),
        multiline: opt_bool(input, "multiline").unwrap_or(false),
        head: opt_usize(input, "head_limit").unwrap_or(DEFAULT_HEAD).max(1),
    })
}

/// What one file contributed.
#[derive(Default)]
struct Found {
    lines: Vec<String>,
    matches: usize,
}

struct Collect<'a> {
    found: &'a mut Found,
    label: &'a str,
    mode: Mode,
    numbers: bool,
}

impl Collect<'_> {
    fn line(&mut self, sep: char, number: Option<u64>, bytes: &[u8]) {
        let text = String::from_utf8_lossy(bytes);
        let text = text.trim_end_matches(['\n', '\r']);
        match (self.numbers, number) {
            (true, Some(n)) => self.found.lines.push(format!("{}{sep}{n}{sep}{text}", self.label)),
            _ => self.found.lines.push(format!("{}{sep}{text}", self.label)),
        }
    }
}

impl Sink for Collect<'_> {
    type Error = io::Error;

    fn matched(&mut self, _s: &Searcher, m: &SinkMatch<'_>) -> Result<bool, io::Error> {
        match self.mode {
            Mode::Files => {
                self.found.matches += 1;
                return Ok(false);
            }
            Mode::Count => self.found.matches += m.lines().count().max(1),
            Mode::Content => {
                let first = m.line_number();
                for (i, l) in m.lines().enumerate() {
                    self.found.matches += 1;
                    self.line(':', first.map(|n| n + i as u64), l);
                }
            }
        }
        Ok(true)
    }

    fn context(&mut self, _s: &Searcher, c: &SinkContext<'_>) -> Result<bool, io::Error> {
        if self.mode == Mode::Content && matches!(c.kind(), SinkContextKind::Before | SinkContextKind::After) {
            self.line('-', c.line_number(), c.bytes());
        }
        Ok(true)
    }

    fn context_break(&mut self, _s: &Searcher) -> Result<bool, io::Error> {
        if self.mode == Mode::Content {
            self.found.lines.push("--".into());
        }
        Ok(true)
    }
}

fn search(o: &Opts, base: &Path, cancel: &tokio::sync::watch::Receiver<bool>) -> Result<String, String> {
    let matcher = RegexMatcherBuilder::new()
        .case_insensitive(o.insensitive)
        .multi_line(o.multiline)
        .dot_matches_new_line(o.multiline)
        .build(&o.pattern)
        .map_err(|e| format!("`{}` is not a valid pattern: {e}", o.pattern))?;
    let mut searcher = SearcherBuilder::new()
        .line_number(true)
        .multi_line(o.multiline)
        .binary_detection(BinaryDetection::quit(0))
        .before_context(o.before)
        .after_context(o.after)
        .build();
    let mut walk = WalkBuilder::new(&o.root);
    walk.hidden(false).require_git(false).filter_entry(|e| e.file_name() != ".git");
    if let Some(g) = &o.glob {
        let mut ov = OverrideBuilder::new(&o.root);
        ov.add(g).map_err(|e| format!("glob `{g}` is not valid: {e}"))?;
        walk.overrides(ov.build().map_err(|e| format!("glob `{g}` is not valid: {e}"))?);
    }
    if let Some(k) = &o.kind {
        let mut tb = TypesBuilder::new();
        tb.add_defaults().select(k);
        walk.types(tb.build().map_err(|_| format!("`{k}` is not a known file type."))?);
    }
    let rel = |p: &Path| p.strip_prefix(base).map_or_else(|_| p.display().to_string(), slashed);
    let mut files: Vec<(String, SystemTime, Found)> = Vec::new();
    for entry in walk.build().flatten() {
        if *cancel.borrow() {
            return Err("interrupted".into());
        }
        if !entry.file_type().is_some_and(|t| t.is_file()) {
            continue;
        }
        let label = rel(entry.path());
        let mut found = Found::default();
        let mut sink = Collect { found: &mut found, label: &label, mode: o.mode, numbers: o.numbers };
        // A file that cannot be read (permissions, a race with a delete) is skipped, as ripgrep does.
        if searcher.search_path(&matcher, entry.path(), &mut sink).is_ok() && found.matches > 0 {
            let when = entry.metadata().ok().and_then(|m| m.modified().ok()).unwrap_or(SystemTime::UNIX_EPOCH);
            files.push((label, when, found));
        }
    }
    Ok(render(o, files))
}

fn render(o: &Opts, mut files: Vec<(String, SystemTime, Found)>) -> String {
    if files.is_empty() {
        return "No matches found.".into();
    }
    let mut lines: Vec<String> = match o.mode {
        Mode::Files => {
            files.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
            files.into_iter().map(|f| f.0).collect()
        }
        Mode::Count => {
            files.sort_by(|a, b| a.0.cmp(&b.0));
            files.into_iter().map(|f| format!("{}:{}", f.0, f.2.matches)).collect()
        }
        Mode::Content => {
            files.sort_by(|a, b| a.0.cmp(&b.0));
            let ctx = o.before > 0 || o.after > 0;
            let mut all = Vec::new();
            for (_, _, f) in files {
                if ctx && !all.is_empty() {
                    all.push("--".to_owned());
                }
                all.extend(f.lines);
            }
            all
        }
    };
    let total = lines.len();
    lines.truncate(o.head);
    let mut text = lines.join("\n");
    if text.chars().count() > CHAR_CAP {
        text = text.chars().take(CHAR_CAP).collect();
        text.push_str("\n(output cut at 30000 characters; narrow the search)");
    } else if total > o.head {
        let _ = write!(text, "\n(showing the first {} of {total}; raise head_limit or narrow the search)", o.head);
    }
    text
}
