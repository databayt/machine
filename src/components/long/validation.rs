use std::path::Path;

use super::config::GOAL_MAX;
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

/// The goal for a run: the task's own title with control characters turned to spaces, leading dashes dropped (so
/// kun never reads the goal as an option), whitespace collapsed and the length capped. None when nothing is left.
#[must_use]
pub fn goal_from_title(title: &str) -> Option<String> {
    let spaced: String = title.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let words = spaced.split_whitespace().collect::<Vec<_>>().join(" ");
    let plain = words.trim_start_matches('-').trim();
    let cut: String = plain.chars().take(GOAL_MAX).collect();
    let goal = cut.trim().to_owned();
    if goal.is_empty() { None } else { Some(goal) }
}

/// Whether the run is private: the task says so, or its class (the formula's own when it has one, else the
/// department's) is private. A class that cannot be read is private.
#[must_use]
pub fn is_private_run(task_private: bool, formula: Option<DataClass>, pack_class: Option<DataClass>) -> bool {
    task_private || formula.or(pack_class).is_none_or(|class| class == DataClass::Private)
}

/// [`is_private_run`] read from kun's files for this task. An unreadable pack is private.
#[must_use]
pub fn task_is_private_run(kun: &Path, task: &Task) -> bool {
    let pack_class = pack::meta_in(kun, &task.department).ok().map(|m| m.data);
    let formula_id = task.formula.as_deref().or(task.kun.formula.as_deref());
    let formula = formula_id.and_then(|id| pack::formula_data(kun, &task.department, id));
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
