//! What a run's own events show: the commands it ran, when, and the files it changed. Pure; the time comes from the caller.

use std::collections::{BTreeMap, BTreeSet};

use super::{block::{self, Said}, checks, config::{MAX_LINKS, MAX_STEPS}, undo::Edits};
use crate::driver::Event;

/// A path that long may have lost its end.
const PATH_CUT: usize = 120;

/// A command that commits: when it ran, its own words, and the shas it printed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Window {
    pub(super) from: u64,
    pub(super) to: u64,
    pub(super) shas: Vec<String>,
    /// The command line, letters and digits only: a commit's subject is found in it whatever the quoting.
    pub(super) words: String,
}

struct Step {
    name: String,
    /// The whole command of a shell call, the path of an edit.
    summary: String,
    from: u64,
}

/// One run, event by event.
#[derive(Default)]
pub(super) struct Fold {
    open: BTreeMap<String, Step>,
    last: u64,
    steps: usize,
    answer: String,
    pub(super) windows: Vec<Window>,
    pub(super) files: BTreeSet<String>,
    pub(super) edits: Edits,
    /// Each check's name and how its last run ended, in the order they were last run.
    pub(super) checks: Vec<(String, bool)>,
    pub(super) links: Vec<String>,
}

/// The letters and digits of a text.
pub(super) fn bare(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).collect()
}

fn is_shell(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    ["bash", "shell", "exec", "powershell", "terminal"].iter().any(|s| n.contains(s))
}

fn is_edit(name: &str) -> bool {
    matches!(name.to_ascii_lowercase().as_str(), "edit" | "write" | "multiedit" | "notebookedit" | "str_replace" | "create" | "patch")
}

/// The shas git prints after a commit: `[main 1a2b3c4] subject`.
fn shas(output: &str) -> Vec<String> {
    output
        .lines()
        .filter_map(|l| l.trim().strip_prefix('[')?.split_once(']'))
        .filter_map(|(head, _)| head.split_whitespace().last())
        .filter(|s| (7..=40).contains(&s.len()) && s.chars().all(|c| c.is_ascii_hexdigit()))
        .map(str::to_owned)
        .collect()
}

/// The issue, pull request or release address a command that opens one printed.
fn opened(command: &str, output: &str) -> Option<String> {
    let opens = ["gh issue create", "issues/ensure.mjs", "gh release create", "gh pr create"].iter().any(|c| command.contains(c));
    opens.then(|| output.split(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | '<' | '>' | ')' | ',')).find(|w| {
        w.strip_prefix("https://github.com/").is_some_and(|r| ["/issues/", "/pull/", "/releases/"].iter().any(|p| r.contains(p)))
    }))?.map(str::to_owned)
}

impl Fold {
    pub(super) fn push(&mut self, event: &Event, now: u64) {
        match event {
            Event::Tool { id, name, summary, line, .. } if self.steps < MAX_STEPS => {
                self.steps += 1;
                let step = Step { name: name.clone(), summary: line.clone().or_else(|| summary.clone()).unwrap_or_default(), from: now };
                match id {
                    Some(id) => {
                        self.open.insert(id.clone(), step);
                    }
                    // This agent reports a step once it is over and never its result: only a commit can be looked up.
                    None => self.window(&Step { from: self.last, ..step }, "", now),
                }
            }
            Event::ToolResult { id, ok, preview, edit, .. } => {
                if let Some(edit) = edit {
                    self.files.insert(edit.path.clone());
                    self.edits.push(edit);
                }
                // An edit that names its own file is done here: the row's path is for show, tidied and redacted.
                if let Some(step) = self.open.remove(id)
                    && edit.is_none()
                {
                    self.finish(&step, *ok, preview, now);
                }
            }
            Event::Text { text } => text.clone_into(&mut self.answer),
            Event::Done { result: Some(r), .. } if self.answer.is_empty() => r.clone_into(&mut self.answer),
            _ => {}
        }
        self.last = now;
    }

    /// What the agent said is left, in its last message.
    pub(super) fn said(&self) -> Said {
        block::said(&self.answer)
    }

    fn window(&mut self, step: &Step, output: &str, now: u64) {
        if !is_shell(&step.name) {
            return;
        }
        let shas = shas(output);
        if step.summary.contains("commit") || !shas.is_empty() {
            self.windows.push(Window { from: step.from, to: now, shas, words: bare(&step.summary) });
        }
    }

    fn finish(&mut self, step: &Step, ok: bool, output: &str, now: u64) {
        if is_edit(&step.name) {
            let path = &step.summary;
            if ok && !path.is_empty() && path.chars().count() < PATH_CUT {
                self.files.insert(path.clone());
            }
            return;
        }
        if !is_shell(&step.name) {
            return;
        }
        self.window(step, output, now);
        if let Some(url) = opened(&step.summary, output)
            && self.links.len() < MAX_LINKS
            && !self.links.contains(&url)
        {
            self.links.push(url);
        }
        // Sent to the background: it has not ended, so it proves nothing.
        if output.starts_with("Command running in background") {
            return;
        }
        if checks::refused(output) {
            return;
        }
        let (names, exit) = checks::of(&step.summary);
        for name in &names {
            // The output decides; the exit code only where nothing can hide it.
            let said = checks::verdict(name, output);
            let passed = if exit { Some(ok && said != Some(false)) } else { said };
            // Run again, so what was known of it is old.
            self.checks.retain(|(n, _)| n != name);
            match passed {
                // Of several checks in one command nobody can tell which one failed, unless it says so itself.
                Some(false) if names.len() > 1 && said != Some(false) => {}
                Some(passed) => self.checks.push(((*name).to_owned(), passed)),
                None => {}
            }
        }
    }
}
