//! What Claude is asked when no formula matched: the person's words, corrected, and a few short notes under them. No form.
//!
//! And for every message, matched or not: the words exactly as they were given, whenever the correction changed them.

use super::{
    enhance::{ASK_IF, flow_lines},
    facts::{GateFacts, TaskFacts},
    formula::is_short,
    refs::already_formula,
};
use crate::intent::{fold::js_trim, read::HAND_PICKED};

const HEAD: [&str; 2] = ["Kun's notes on this request (a guess; the words above decide):", "ملاحظات كُن على هذا الطلب (تخمين؛ الكلمات أعلاه هي الحاكمة):"];
const TYPED: [&str; 2] = ["The person's own words, before Kun corrected them (they win where the two differ):", "كلمات الشخص كما هي قبل تصحيح كُن (هي الحاكمة عند الاختلاف):"];

/// The request and its notes. A greeting or a short line goes as it is.
#[must_use]
pub fn with_notes(text: &str, g: &GateFacts, task: Option<&TaskFacts>, flow: &[String], ar: bool) -> String {
    if is_short(text) {
        return text.to_owned();
    }
    let k = usize::from(ar);
    let mut notes = Vec::new();
    if let (Some(named), Some(work)) = (g.repo_named.as_deref().filter(|n| !n.is_empty()), g.work_repo.as_deref().filter(|w| !w.is_empty()))
        && named != work
    {
        notes.push(if ar {
            format!("- {named} مذكور وليس مستودع العمل ({work})؛ أكد قبل تغييره")
        } else {
            format!("- {named} is named but is not the working repo ({work}); confirm before changing it")
        });
    }
    if !g.skills.is_empty() {
        notes.push(format!("- {}: {}", if ar { "مهارات قد تفيد" } else { "Skills that may help" }, g.skills.join(", ")));
    }
    if let Some(t) = task {
        notes.extend(t.assumptions.iter().filter(|a| !a.starts_with(HAND_PICKED)).map(|a| format!("- {a}")));
        notes.extend(t.missing.iter().map(|m| format!("- {}: {} \u{2014} {}", if ar { "غير مذكور" } else { "Not given" }, m.label, ASK_IF[k])));
    }
    if !flow.is_empty() {
        notes.push(flow_lines(flow));
    }
    if notes.is_empty() { text.to_owned() } else { format!("{text}\n\n{}\n{}", HEAD[k], notes.join("\n")) }
}

/// The person's words inside a prepared prompt: what stands under its first heading, or before Kun's notes. What Kun adds
/// must not be read as if the person had said it ("Department:" once made every filled request one about setting up). Pure.
#[must_use]
pub(crate) fn words_in(prompt: &str) -> &str {
    let text = prompt.trim_start();
    let text = if text.starts_with("## ") && already_formula(text) { text.split_once('\n').map_or("", |(_, rest)| rest) } else { text };
    let ends = ["\n## ", HEAD[0], HEAD[1], TYPED[0], TYPED[1]];
    let end = ends.iter().filter_map(|e| text.find(e)).min().unwrap_or(text.len());
    text[..end].trim()
}

/// The prompt with the words as they were given at its end, when the correction changed them.
#[must_use]
pub fn with_typed(prompt: String, typed: &str, corrected: &str, ar: bool) -> String {
    let plain = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ");
    if plain(typed) == plain(corrected) {
        return prompt;
    }
    format!("{prompt}\n\n{}\n{}", TYPED[usize::from(ar)], js_trim(typed))
}
