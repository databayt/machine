//! The follow-up list as the screen draws it: the rows in the order they cost the most when they wait, the payments for the
//! Due tab and the schools standing at each step of the line. Moved from the page (`pure.ts`'s `sortRows`, `rowsOfKind` and
//! `rowsAtStep`); `today.fixture.json` holds what the page answered for each case.

use std::{cmp::Ordering, collections::BTreeMap};

use super::types::{Today, TodayRow};

/// Reply first, then payment, stalled, a draft to send, warm: what costs the most when it waits.
const KIND_ORDER: [&str; 5] = ["reply", "payment", "stall", "draft", "warm"];

/// The CRM stages behind a step of the line (the steps that are schools a person works).
const STEP_STAGES: [(&str, &[&str]); 3] = [("talking", &["warm", "discovery", "demo", "replied"]), ("trial", &["trial", "pilot"]), ("paying", &["paid"])];

fn kind_rank(kind: &str) -> usize {
    KIND_ORDER.iter().position(|k| *k == kind).unwrap_or(KIND_ORDER.len())
}

/// The order `localeCompare` gives ids (hex digits and `-`): `-` before digits before letters, letters without regard to case
/// at first, then a lower-case letter before the same upper-case one.
fn id_cmp(a: &str, b: &str) -> Ordering {
    let primary = |c: char| match c {
        '-' => 0,
        d if d.is_ascii_digit() => 10 + u32::from(d) - u32::from('0'),
        l => 100 + u32::from(l.to_ascii_lowercase()),
    };
    a.chars().map(primary).cmp(b.chars().map(primary)).then_with(|| b.chars().cmp(a.chars()))
}

/// Highest priority first, then by kind, then by company id (so the order never jumps).
fn order(rows: &mut [TodayRow]) {
    rows.sort_by(|a, b| b.priority.partial_cmp(&a.priority).unwrap_or(Ordering::Equal).then_with(|| kind_rank(&a.kind).cmp(&kind_rank(&b.kind))).then_with(|| id_cmp(&a.company_id, &b.company_id)));
}

/// The rows, in order, with the payments and the schools of each step worked out beside them.
#[must_use]
pub(super) fn arranged(as_of: Option<String>, mut rows: Vec<TodayRow>) -> Today {
    order(&mut rows);
    let due = rows.iter().filter(|r| r.kind == "payment").cloned().collect();
    let mut by_step = BTreeMap::new();
    for (step, stages) in STEP_STAGES {
        let mut seen: Vec<&str> = Vec::new();
        let mut at = Vec::new();
        for row in rows.iter().filter(|r| stages.contains(&r.stage.to_lowercase().as_str())) {
            if !seen.contains(&row.company_id.as_str()) {
                seen.push(&row.company_id);
                at.push(row.clone());
            }
        }
        if !at.is_empty() {
            by_step.insert(step.to_owned(), at);
        }
    }
    Today { as_of, rows, due, by_step }
}

#[cfg(test)]
#[path = "today_test.rs"]
mod tests;
