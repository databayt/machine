//! Skills: `SKILL.md` files under `~/.claude/skills/*` and `<cwd>/.claude/skills/*`. The prompt lists each by name and
//! one line; the `skill` tool hands back the whole file when the model asks for one by name.

use std::{fmt::Write as _, path::{Path, PathBuf}};

use serde_json::{Value, json};

use super::super::{
    tool::{Tool, ToolCtx, ToolOutput},
    wire::BoxFut,
};

const BODY_CAP: usize = 60_000;
const LINE_CAP: usize = 110;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Skill {
    pub name: String,
    pub description: String,
    /// The folder holding `SKILL.md`.
    pub dir: PathBuf,
}

/// `(name, description, body)` of a `SKILL.md`: the `---` block at the top, read as `key: value` lines (folded and
/// literal block values included), and what follows it.
#[must_use]
pub fn parse(text: &str) -> (Option<String>, Option<String>, String) {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let Some(rest) = text.strip_prefix("---").and_then(|r| r.strip_prefix('\n').or_else(|| r.strip_prefix("\r\n"))) else {
        return (None, None, text.to_owned());
    };
    let (front, body) = match rest.find("\n---") {
        Some(at) => (&rest[..at], rest[at + 4..].trim_start_matches(['\r', '\n'])),
        None => return (None, None, text.to_owned()),
    };
    let lines: Vec<&str> = front.lines().collect();
    let value = |key: &str| -> Option<String> {
        let i = lines.iter().position(|l| l.strip_prefix(key).is_some_and(|r| r.starts_with(':')))?;
        let first = lines[i][key.len() + 1..].trim();
        let v = if first.starts_with(['>', '|']) {
            lines[i + 1..].iter().take_while(|l| l.starts_with([' ', '\t']) || l.trim().is_empty()).map(|l| l.trim()).filter(|l| !l.is_empty()).collect::<Vec<_>>().join(" ")
        } else {
            first.trim_matches(['"', '\'']).to_owned()
        };
        Some(v).filter(|v| !v.is_empty())
    };
    (value("name"), value("description"), body.to_owned())
}

fn scan(root: &Path, out: &mut Vec<Skill>) {
    let Ok(rd) = std::fs::read_dir(root) else { return };
    for e in rd.flatten() {
        let dir = e.path();
        let file = dir.join("SKILL.md");
        // metadata (not file_type) follows symlinks: skill folders are often linked in
        if !std::fs::metadata(&file).is_ok_and(|m| m.is_file()) {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(&file) else { continue };
        let (name, description, _) = parse(&text);
        let name = name.unwrap_or_else(|| e.file_name().to_string_lossy().into_owned());
        let skill = Skill { name, description: description.unwrap_or_default(), dir };
        match out.iter_mut().find(|s| s.name == skill.name) {
            Some(slot) => *slot = skill,
            None => out.push(skill),
        }
    }
}

/// The user's skills, then the folder's (a folder skill replaces a user skill of the same name), by name.
#[must_use]
pub fn discover(cwd: &Path, home: Option<&Path>) -> Vec<Skill> {
    let mut out = Vec::new();
    if let Some(h) = home {
        scan(&h.join(".claude/skills"), &mut out);
    }
    scan(&cwd.join(".claude/skills"), &mut out);
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

fn clip(s: &str, n: usize) -> String {
    let one: String = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if one.chars().count() <= n { one } else { one.chars().take(n).collect::<String>() + "…" }
}

/// One line per skill (`- name: description`), within `cap` characters; skills that do not fit are named at the end.
#[must_use]
pub fn listing(skills: &[Skill], cap: usize) -> String {
    let (mut out, mut used, mut rest) = (String::new(), 0usize, Vec::new());
    for s in skills {
        let line = if s.description.is_empty() { format!("- {}\n", s.name) } else { format!("- {}: {}\n", s.name, clip(&s.description, LINE_CAP)) };
        let n = line.chars().count();
        if used + n > cap {
            rest.push(s.name.as_str());
        } else {
            used += n;
            out.push_str(&line);
        }
    }
    if !rest.is_empty() {
        let _ = writeln!(out, "Also available by name: {}", rest.join(", "));
    }
    out
}

pub struct SkillTool {
    skills: Vec<Skill>,
}

impl SkillTool {
    #[must_use]
    pub fn new(skills: Vec<Skill>) -> Self {
        Self { skills }
    }
}

impl Tool for SkillTool {
    fn name(&self) -> &'static str {
        "skill"
    }

    fn description(&self) -> &'static str {
        "Load the full instructions of a skill listed in the system prompt, by its name. Use it when a skill fits the task, then follow what it says."
    }

    fn schema(&self) -> Value {
        json!({"type": "object", "properties": {"name": {"type": "string", "description": "The skill's name, as listed."}}, "required": ["name"]})
    }

    fn read_only(&self) -> bool {
        true
    }

    fn run<'a>(&'a self, _ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let name = input.get("name").and_then(Value::as_str).unwrap_or_default().trim_start_matches('/');
            // only a listed name is looked up: the model's text is never joined into a path
            let Some(skill) = self.skills.iter().find(|s| s.name == name) else {
                let known: Vec<&str> = self.skills.iter().map(|s| s.name.as_str()).take(60).collect();
                return ToolOutput::error(format!("There is no skill named `{name}`. Known skills: {}.", known.join(", ")));
            };
            match tokio::fs::read_to_string(skill.dir.join("SKILL.md")).await {
                Ok(text) => {
                    let (_, _, body) = parse(&text);
                    let body = if body.chars().count() > BODY_CAP { body.chars().take(BODY_CAP).collect::<String>() + "\n[cut]" } else { body };
                    ToolOutput::text(format!("Skill folder: {}\n\n{body}", skill.dir.display()))
                }
                Err(e) => ToolOutput::error(format!("cannot read the skill `{name}`: {e}")),
            }
        })
    }
}
