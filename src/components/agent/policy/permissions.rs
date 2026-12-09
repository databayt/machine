//! Modes and rules. A rule is Claude's settings syntax (`Bash(git status:*)`, `Edit(src/**)`,
//! `WebFetch(domain:example.com)`, `mcp__server__*`); precedence is deny, then ask, then allow, then the mode.

use std::path::{Component, Path, PathBuf};

use regex::Regex;
use serde_json::Value;

use super::command::{segments, spec_matches};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Mode {
    /// Only tools that change nothing run.
    Plan,
    /// What changes things asks first.
    #[default]
    Default,
    /// Edits inside the working folder go through; the shell and other changes ask.
    AcceptEdits,
    /// Everything runs, except what a rule denies or asks about.
    Auto,
}

impl Mode {
    #[must_use]
    pub fn parse(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().replace(['-', '_'], "").as_str() {
            "plan" => Some(Self::Plan),
            "default" | "ask" => Some(Self::Default),
            "acceptedits" => Some(Self::AcceptEdits),
            "auto" | "bypasspermissions" => Some(Self::Auto),
            _ => None,
        }
    }
}

/// Claude's tool name as ours.
#[must_use]
pub fn our_name(claude: &str) -> String {
    match claude {
        "Bash" => "bash",
        "Edit" | "MultiEdit" => "edit",
        "Write" | "NotebookEdit" => "write",
        "Read" => "read",
        "Glob" => "glob",
        "Grep" => "grep",
        "LS" => "list",
        "WebFetch" => "web_fetch",
        "WebSearch" => "web_search",
        "Task" => "task",
        "TodoWrite" => "todo",
        "Skill" => "skill",
        other if other.starts_with("mcp__") => other,
        other => return other.to_ascii_lowercase(),
    }
    .to_owned()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Rule {
    pub raw: String,
    tool: String,
    spec: Option<String>,
}

impl Rule {
    #[must_use]
    pub fn parse(raw: &str) -> Option<Self> {
        let raw = raw.trim();
        let (name, spec) = match raw.split_once('(') {
            Some((n, rest)) => (n.trim(), Some(rest.strip_suffix(')')?.trim().to_owned())),
            None => (raw, None),
        };
        (!name.is_empty()).then(|| Self { raw: raw.to_owned(), tool: our_name(name), spec: spec.filter(|s| !s.is_empty()) })
    }

    fn covers(&self, tool: &str) -> bool {
        if let Some(server) = self.tool.strip_prefix("mcp__") {
            return match server.strip_suffix("__*") {
                Some(s) => tool.starts_with(&format!("mcp__{s}__")),
                None => tool == self.tool || (!server.contains("__") && tool.starts_with(&format!("{}__", self.tool))),
            };
        }
        match self.tool.as_str() {
            "edit" => matches!(tool, "edit" | "write"),
            "read" => matches!(tool, "read" | "list" | "glob" | "grep"),
            t => t == tool,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Rules {
    pub allow: Vec<Rule>,
    pub ask: Vec<Rule>,
    pub deny: Vec<Rule>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Decision {
    Allow,
    Ask(String),
    Deny(String),
}

pub struct Permissions {
    pub mode: Mode,
    pub rules: Rules,
    pub cwd: PathBuf,
    pub home: Option<PathBuf>,
}

/// An absolute path without `.` and `..`, written with `/`. Symlinks are not followed.
#[must_use]
pub fn normalize(path: &str, cwd: &Path, home: Option<&Path>) -> String {
    let p = match (path.strip_prefix("~/"), home) {
        (Some(rest), Some(h)) => h.join(rest),
        _ if path == "~" && home.is_some() => home.map(Path::to_path_buf).unwrap_or_default(),
        _ => PathBuf::from(path),
    };
    let full = if p.is_absolute() { p } else { cwd.join(p) };
    let mut out = PathBuf::new();
    for c in full.components() {
        match c {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out.to_string_lossy().replace('\\', "/")
}

fn glob_regex(pat: &str) -> Option<Regex> {
    let (mut re, chars) = (String::from("^"), pat.chars().collect::<Vec<_>>());
    let mut i = 0;
    while i < chars.len() {
        match chars[i] {
            '*' if chars.get(i + 1) == Some(&'*') => {
                if chars.get(i + 2) == Some(&'/') {
                    re.push_str("(?:.*/)?");
                    i += 3;
                } else {
                    re.push_str(".*");
                    i += 2;
                }
                continue;
            }
            '*' => re.push_str("[^/]*"),
            '?' => re.push_str("[^/]"),
            c => re.push_str(&regex::escape(&c.to_string())),
        }
        i += 1;
    }
    if !pat.contains(['*', '?']) {
        re.push_str("(?:/.*)?");
    }
    re.push('$');
    Regex::new(&format!("(?s){re}")).ok()
}

impl Permissions {
    #[must_use]
    pub fn new(mode: Mode, rules: Rules, cwd: PathBuf, home: Option<PathBuf>) -> Self {
        Self { mode, rules, cwd, home }
    }

    /// The path a call is about: `path` or `file_path`, else the working folder.
    fn path_of(&self, input: &Value) -> String {
        let raw = input.get("path").or_else(|| input.get("file_path")).and_then(Value::as_str).unwrap_or(".");
        normalize(raw, &self.cwd, self.home.as_deref())
    }

    /// A path rule's pattern as an absolute glob: `//x` absolute, `~/x` home, `/x` and `x` from the folder
    /// (a bare name with no slash matches at any depth).
    fn path_matches(&self, spec: &str, path: &str) -> bool {
        let pat = if let Some(abs) = spec.strip_prefix("//") {
            normalize(&format!("/{abs}"), &self.cwd, self.home.as_deref())
        } else if spec.starts_with("~/") {
            normalize(spec, &self.cwd, self.home.as_deref())
        } else {
            let rel = spec.trim_start_matches('/');
            let rel = if spec.contains('/') { rel.to_owned() } else { format!("**/{rel}") };
            format!("{}/{rel}", self.cwd.to_string_lossy().replace('\\', "/").trim_end_matches('/'))
        };
        glob_regex(&pat).is_some_and(|r| r.is_match(path))
    }

    fn arg_matches(&self, r: &Rule, tool: &str, input: &Value) -> bool {
        let Some(spec) = r.spec.as_deref() else { return true };
        match tool {
            "bash" => input.get("command").and_then(Value::as_str).is_some_and(|c| spec_matches(spec, c)),
            "web_fetch" => spec.strip_prefix("domain:").is_some_and(|d| {
                let host = input.get("url").and_then(Value::as_str).and_then(|u| reqwest::Url::parse(u).ok()).and_then(|u| u.host_str().map(str::to_ascii_lowercase));
                host.is_some_and(|h| h == d.to_ascii_lowercase() || h.ends_with(&format!(".{}", d.to_ascii_lowercase())))
            }),
            "read" | "edit" | "write" | "list" | "glob" | "grep" => self.path_matches(spec, &self.path_of(input)),
            _ => false,
        }
    }

    /// The first rule in `list` the call hits. A shell command is checked one simple command at a time: a deny
    /// or ask rule needs one of them to hit; an allow rule (`every`) needs all of them to.
    fn hit<'a>(&self, list: &'a [Rule], tool: &str, input: &Value, every: bool) -> Option<&'a Rule> {
        if tool != "bash" {
            return list.iter().find(|r| r.covers(tool) && self.arg_matches(r, tool, input));
        }
        let cmd = input.get("command").and_then(Value::as_str).unwrap_or_default();
        let segs = segments(cmd);
        let hits: Vec<Option<&Rule>> = segs.iter().map(|s| list.iter().find(|r| r.covers("bash") && r.spec.as_deref().is_none_or(|sp| spec_matches(sp, s)))).collect();
        if every { if hits.is_empty() || hits.iter().any(Option::is_none) { None } else { hits[0] } } else { hits.into_iter().flatten().next() }
    }

    /// A refusal no approval can lift: a deny rule, or a change in plan mode.
    #[must_use]
    pub fn deny_reason(&self, tool: &str, input: &Value, read_only: bool) -> Option<String> {
        if let Some(r) = self.hit(&self.rules.deny, tool, input, false) {
            return Some(format!("the rule `{}` forbids this", r.raw));
        }
        (self.mode == Mode::Plan && !read_only).then(|| format!("plan mode only reads: `{tool}` can change things. Describe the change in your plan instead of making it."))
    }

    #[must_use]
    pub fn decide(&self, tool: &str, input: &Value, read_only: bool) -> Decision {
        if let Some(why) = self.deny_reason(tool, input, read_only) {
            return Decision::Deny(why);
        }
        if let Some(r) = self.hit(&self.rules.ask, tool, input, false) {
            return Decision::Ask(format!("the rule `{}` asks first", r.raw));
        }
        if self.hit(&self.rules.allow, tool, input, true).is_some() {
            return Decision::Allow;
        }
        let in_cwd = || normalize(".", &self.cwd, None).as_str() == self.path_of(input) || self.path_of(input).starts_with(&format!("{}/", normalize(".", &self.cwd, None).trim_end_matches('/')));
        match self.mode {
            Mode::Auto => Decision::Allow,
            _ if read_only => Decision::Allow,
            Mode::AcceptEdits if matches!(tool, "edit" | "write") && in_cwd() => Decision::Allow,
            Mode::AcceptEdits => Decision::Ask(format!("`{tool}` needs approval")),
            _ => Decision::Ask(format!("`{tool}` can change things and needs approval")),
        }
    }
}
