//! Claude's settings files, read for the two things the agent honours: `permissions` and `hooks`.
//! Order, weakest first: `~/.claude/settings.json`, `<cwd>/.claude/settings.json`, `<cwd>/.claude/settings.local.json`.
//! The rule lists and the hooks of every file add up; the default mode is the last one set.

use std::path::{Path, PathBuf};

use serde_json::Value;

use super::{
    hooks::HooksCfg,
    permissions::{Mode, Rule, Rules},
};

#[derive(Debug, Clone, Default)]
pub struct Settings {
    pub rules: Rules,
    pub hooks: HooksCfg,
    pub mode: Option<Mode>,
}

/// The three files, weakest first.
#[must_use]
pub fn files(cwd: &Path, home: Option<&Path>) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = home.map(|h| h.join(".claude/settings.json")).into_iter().collect();
    v.push(cwd.join(".claude/settings.json"));
    v.push(cwd.join(".claude/settings.local.json"));
    v
}

fn add(list: &mut Vec<Rule>, v: Option<&Value>) {
    for r in v.and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str).filter_map(Rule::parse) {
        if !list.contains(&r) {
            list.push(r);
        }
    }
}

impl Settings {
    /// Folds one file's text in. Anything unreadable or unknown is skipped: a settings file shared with Claude Code
    /// holds much that is not ours.
    pub fn merge(&mut self, text: &str) {
        let Ok(v) = serde_json::from_str::<Value>(text) else { return };
        let p = &v["permissions"];
        add(&mut self.rules.allow, p.get("allow"));
        add(&mut self.rules.ask, p.get("ask"));
        add(&mut self.rules.deny, p.get("deny"));
        if let Some(m) = p.get("defaultMode").and_then(Value::as_str).and_then(Mode::parse) {
            self.mode = Some(m);
        }
        if v.get("disableAllHooks").and_then(Value::as_bool) != Some(true) {
            self.hooks.merge(&v["hooks"]);
        }
    }

    #[must_use]
    pub fn load(cwd: &Path, home: Option<&Path>) -> Self {
        let mut s = Self::default();
        for f in files(cwd, home) {
            if let Ok(text) = std::fs::read_to_string(&f) {
                s.merge(&text);
            }
        }
        s
    }
}
