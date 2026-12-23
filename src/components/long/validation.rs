use std::path::Path;

use super::{
    config::{GOAL_MAX, TYPED_MAX},
    types::{Pay, TypedGoal},
};
use crate::{
    network::valid_task_id,
    pack::{self, DataClass},
    tasks::model::Task,
};

/// Whether this `long.mjs` is the new one: it names `--parent databayt/` and `status --json` in its usage text. An
/// older one has neither, and would file an issue for the word `status`.
#[must_use]
pub fn source_is_new(source: &str) -> bool {
    source.contains("--parent databayt/") && source.contains("status --json")
}

/// The words on one line: control characters turned to spaces, whitespace collapsed.
fn one_line(text: &str) -> String {
    let spaced: String = text.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    spaced.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The goal of a message typed in the chat, on one line. None when nothing is left, or when it is over [`TYPED_MAX`]: a goal
/// the person wrote is never cut without a word.
#[must_use]
pub fn goal_from_words(text: &str) -> Option<String> {
    let words = one_line(text);
    // Every dash in front goes, however they are spaced: "- --private x" must not end as an option.
    let goal = words.trim_start_matches(|c: char| c == '-' || c.is_whitespace()).to_owned();
    (!goal.is_empty() && goal.chars().count() <= TYPED_MAX).then_some(goal)
}

/// The goal for a run: the task's own title with control characters turned to spaces, leading dashes dropped (so
/// kun never reads the goal as an option), whitespace collapsed and the length capped. None when nothing is left.
#[must_use]
pub fn goal_from_title(title: &str) -> Option<String> {
    let cut: String = one_line(title).trim_start_matches('-').trim().chars().take(GOAL_MAX).collect();
    let goal = cut.trim().to_owned();
    if goal.is_empty() { None } else { Some(goal) }
}

/// Whether the run is private: the task says so, or its class (the formula's own when it has one, else the
/// department's) is private. A class that cannot be read is private.
#[must_use]
pub fn is_private_run(task_private: bool, formula: Option<DataClass>, pack_class: Option<DataClass>) -> bool {
    task_private || formula.or(pack_class).is_none_or(|class| class == DataClass::Private)
}

/// [`is_private_run`] read from kun's files for this task. An unreadable pack is private. It decides which repo the issue
/// goes to, so it reads what the files declare: the data policy does not open it.
#[must_use]
pub fn task_is_private_run(kun: &Path, task: &Task) -> bool {
    let pack_class = pack::meta_in(kun, &task.department).ok().map(|m| m.records);
    let formula_id = task.formula.as_deref().or(task.kun.formula.as_deref());
    let formula = formula_id.and_then(|id| pack::formula_records(kun, &task.department, id));
    is_private_run(task.is_private, formula, pack_class)
}

/// The arguments after `node` that start a run: the script, then every option, then the goal last as one element.
/// Options come first so no goal can be taken for a verb (`stop`, `status`) and a goal never follows a flag that
/// wants a value. `id` must already be a valid task id; it names the parent and the repo.
#[must_use]
pub fn start_args(script: &str, id: &str, goal: &str, private: bool) -> Option<Vec<String>> {
    if !valid_task_id(id) {
        return None;
    }
    let repo = id.strip_prefix("databayt/")?.split_once('#')?.0;
    let mut args = vec![
        script.to_owned(),
        "--parent".to_owned(),
        id.to_owned(),
        "--in".to_owned(),
        format!("databayt/{repo}"),
        "--repo".to_owned(),
        repo.to_owned(),
    ];
    if private {
        args.push("--private".to_owned());
    }
    args.push(goal.to_owned());
    Some(args)
}

/// The arguments after `node` that start a run for a typed goal: as [`start_args`], with no parent. The plan the person picked names the
/// agent (`fcc` is kun's free pool); with none picked it is kun's choice. Private work names none: kun runs it on Claude only.
#[must_use]
pub fn goal_args(script: &str, ask: &TypedGoal) -> Option<Vec<String>> {
    if !pack::valid_name(&ask.repo) {
        return None;
    }
    let mut args = vec![script.to_owned(), "--in".to_owned(), format!("databayt/{}", ask.repo), "--repo".to_owned(), ask.repo.clone()];
    if ask.private {
        args.push("--private".to_owned());
    } else if let Some(pay) = ask.pay {
        args.push("--to".to_owned());
        args.push(if pay == Pay::Free { "fcc" } else { "claude" }.to_owned());
    }
    args.push(ask.goal.clone());
    Some(args)
}

/// The title kun gives a run for this goal (`long: ` and its first 60 characters): how a run already open for it is found.
#[must_use]
pub fn title_of(goal: &str) -> String {
    format!("long: {}", goal.chars().take(60).collect::<String>())
}
