//! The standard form of a request no department formula matched: the same five headings, filled with what is known.
//!
//! It is not the department's skeleton ([`super::enhance`]): that one is written for a person who fills it, and its hints would
//! reach the agent as if they were the request. Nothing here is a placeholder, and nothing asks the agent to restate the task.
//!
//! It is kept short on purpose. A first version (23 Dec 2026) also carried the category's deliverable, the lane and every rule of
//! the department: judged blind on seven requests it lost to the plain words four to three and wrote 70% more, because a question
//! was told to write a docs page and to mind the deploy rules.

use super::{
    enhance::{ASK_IF, HEADINGS_AR, HEADINGS_EN, constraint_bullets, detected, flow_lines, labels, with_precedence},
    facts::{GateFacts, PackFacts, TaskFacts},
};
use crate::intent::{fold::js_trim, read::HAND_PICKED};

/// What the form is filled with besides the words, the gate and the pack.
#[derive(Debug, Clone, Copy, Default)]
pub struct Parts<'a> {
    pub task: Option<&'a TaskFacts>,
    /// The attached rows.
    pub refs: &'a [String],
    /// What the person chose on the screen (`signals.rs`).
    pub chosen: &'a [String],
    /// The request kind's steps: they say what comes back.
    pub flow: &'a [String],
    /// The request changes, writes or sends something: only then are the department's rules about it.
    pub changes: bool,
}

/// The kinds of request that change, write or send something (kun's `_shared/intents.json`).
pub const CHANGES: [&str; 6] = ["build", "fix", "write", "make", "account", "operate"];

const NONE: [&str; 2] = ["None given.", "لا يوجد."];
const ONLY: [&str; 2] = ["- Only what was asked: nothing is changed, filed or sent unless the words ask for it.", "- المطلوب فقط: لا يُغيَّر شيء ولا يُسجَّل ولا يُرسَل إلا إذا طلبته الكلمات."];
const ANSWER: [&str; 2] = ["- What was asked for, as short as it can be and still be complete.", "- المطلوب نفسه، بأقصر صورة كاملة."];

fn context(g: &GateFacts, x: &Parts<'_>, ar: bool) -> String {
    let l = labels(ar);
    // The route and its lane are Kun's own settings: they say nothing to the agent.
    let mut out = detected(&GateFacts { route: None, ..g.clone() }, l, ar);
    out.extend(x.chosen.iter().cloned());
    if let Some(t) = x.task {
        out.extend(t.assumptions.iter().filter(|a| !a.starts_with(HAND_PICKED)).map(|a| format!("- {}: {a}", l.assumed)));
        out.extend(t.missing.iter().map(|m| format!("- {}: {} \u{2014} {}", l.missing, m.label, ASK_IF[usize::from(ar)])));
    }
    out.join("\n")
}

/// `text` as the standard form. The words stand under Task exactly as they came.
#[must_use]
pub fn standard(text: &str, g: &GateFacts, pack: Option<&PackFacts>, x: &Parts<'_>, ar: bool) -> String {
    let k = usize::from(ar);
    let sections = [
        js_trim(text).to_owned(),
        context(g, x, ar),
        if x.refs.is_empty() { NONE[k].to_owned() } else { x.refs.join("\n") },
        with_precedence(constraint_bullets(pack).filter(|_| x.changes).unwrap_or_else(|| ONLY[k].to_owned()), x.refs, ar),
        if x.flow.is_empty() { ANSWER[k].to_owned() } else { flow_lines(x.flow) },
    ];
    let heads = if ar { HEADINGS_AR } else { HEADINGS_EN };
    heads.iter().zip(sections).map(|(h, s)| format!("## {h}\n{s}")).collect::<Vec<_>>().join("\n\n")
}

#[cfg(test)]
#[path = "standard_test.rs"]
mod tests;
