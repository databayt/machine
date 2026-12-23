//! What the person chose with the controls beside the words: the selects, the panel, a quick action, a command, the agent.
//!
//! The words are read by the gate; these say what the screen adds to them. A choice made for this message is `explicit`, a
//! standing select is `selected`: it was set for earlier work, so it completes the words and never argues with them.

use serde::Deserialize;

use crate::intent::read::{TaskSource, TaskSpec};

/// The longest value a control may hand over, in characters: longer is cut, never refused.
const VALUE_MAX: usize = 200;
/// The most panel choices read.
const PANEL_MAX: usize = 24;

/// One choice of the panel (its tabs and fine controls): the key and what was chosen.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(default)]
pub struct Choice {
    pub key: String,
    pub value: String,
}

/// The controls as they stood when the message was sent. Every field may be absent.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Signals {
    pub sub: Option<String>,
    pub block: Option<String>,
    /// The block's folder in the repo, when kun's index knows it.
    pub block_path: Option<String>,
    /// `databayt/<repo>#<n>`: the person's own open sprint task, which nobody picked for this message. It is recorded, never said:
    /// an agent told of it would work on it. (The company context names it where it belongs.)
    pub issue: Option<String>,
    /// The panel's choices, when they compose no formula of their own.
    pub panel: Vec<Choice>,
    /// The panel's own one-line sentence for them.
    pub panel_line: Option<String>,
    /// Where the words came from besides the keyboard: `option`, `chip`, `panel`, `command`, `handoff`.
    pub origin: Option<String>,
    pub agent: Option<String>,
    pub model: Option<String>,
    pub effort: Option<String>,
    pub mode: Option<String>,
}

/// One line, at most [`VALUE_MAX`] characters; None when nothing is left.
fn clean(v: Option<&str>) -> Option<String> {
    let one = v?.split_whitespace().collect::<Vec<_>>().join(" ");
    (!one.is_empty()).then(|| one.chars().take(VALUE_MAX).collect())
}

impl Signals {
    /// The panel's choices that say something.
    fn choices(&self) -> Vec<(String, String)> {
        self.panel.iter().take(PANEL_MAX).filter_map(|c| Some((clean(Some(&c.key))?, clean(Some(&c.value))?))).collect()
    }

    /// The Context lines. `stays`: the request runs in the department it was sent from. A sub-department and the panel belong to
    /// that department, so they are left out when the words took the request to another one.
    #[must_use]
    pub fn lines(&self, stays: bool, ar: bool) -> Vec<String> {
        let mut out = Vec::new();
        let mut row = |en: &str, arabic: &str, v: String| out.push(format!("- {}: {v}", if ar { arabic } else { en }));
        if let Some(sub) = clean(self.sub.as_deref()).filter(|_| stays) {
            row("Sub-department", "القسم الفرعي", sub);
        }
        if let Some(block) = clean(self.block.as_deref()) {
            row("Block selected", "الجزء المختار", clean(self.block_path.as_deref()).map_or(block.clone(), |p| format!("{block} ({p})")));
        }
        let panel = self.choices();
        if stays && !panel.is_empty() {
            let picks = panel.iter().map(|(k, v)| format!("{k}: {v}")).collect::<Vec<_>>().join(", ");
            row("Chosen in the panel", "المختار في اللوحة", clean(self.panel_line.as_deref()).map_or(picks.clone(), |l| format!("{l} ({picks})")));
        }
        out
    }

    /// The lines under a text that is not a form (a reply, a brief, a formula already filled); empty when nothing was chosen.
    #[must_use]
    pub fn block(&self, stays: bool, ar: bool) -> String {
        let lines = self.lines(stays, ar);
        if lines.is_empty() {
            return String::new();
        }
        format!("\n\n{}\n{}", if ar { "المختار على الشاشة (الكلمات هي الحاكمة عند الاختلاف):" } else { "Chosen on the screen (the words win where they differ):" }, lines.join("\n"))
    }

    /// The task with every control on it as a source, and the selected sub-department when the words named none.
    #[must_use]
    pub fn on_task(&self, mut task: TaskSpec, stays: bool) -> TaskSpec {
        let mut add = |kind: &str, value: Option<String>, authority: &'static str| {
            if let Some(value) = value {
                task.sources.push(TaskSource { kind: kind.to_owned(), value: Some(value), authority });
            }
        };
        let sub = clean(self.sub.as_deref()).filter(|_| stays);
        add("sub", sub.clone(), "selected");
        add("block", clean(self.block.as_deref()), "selected");
        add("issue", clean(self.issue.as_deref()), "inferred");
        if stays {
            for (k, v) in self.choices() {
                add("panel", Some(format!("{k}={v}")), "explicit");
            }
        }
        add("origin", clean(self.origin.as_deref()), "explicit");
        add("agent", clean(self.agent.as_deref()), "selected");
        add("model", clean(self.model.as_deref()), "selected");
        add("effort", clean(self.effort.as_deref()), "selected");
        add("mode", clean(self.mode.as_deref()), "selected");
        if task.department.sub.is_none() {
            task.department.sub = sub;
        }
        task
    }
}

#[cfg(test)]
#[path = "signals_test.rs"]
mod tests;
