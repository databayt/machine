//! The data class of a run: private work stays on the person's own Claude.

use crate::{
    model::Brain,
    driver::{DriverKind, Job},
    gate::redact::redact,
    network::valid_task_id,
    pack::{self, DataClass, PackError},
    profile::Resolved,
    tasks,
};

use super::types::ChatError;

/// The formula that may speak for a run's class: only the one that opens a session. The UI keeps naming
/// that formula on every later turn, but a later turn is the person typing, and in a private department
/// typed text is private whatever opened the chat.
pub(super) fn class_formula(resumed: bool, formula: Option<&str>) -> Option<&str> {
    if resumed { None } else { formula }
}

/// `class`, raised to private when the message cites client data or its session did; never lowered.
pub(super) fn raise_class(class: DataClass, cites_private: bool) -> DataClass {
    if cites_private { DataClass::Private } else { class }
}

/// The class a run is held to: a private task is private; else the formula's own class when it
/// declares one; else the department's. (A private department with no formula is therefore private.)
pub(super) fn run_class(task_private: bool, formula: Option<DataClass>, pack_class: DataClass) -> DataClass {
    if task_private { DataClass::Private } else { formula.unwrap_or(pack_class) }
}

/// [`run_class`] read from kun's files for `department` and the formula id the UI names. An id that is
/// not a formula of the department (or has no class) leaves the department's class standing. With kun's data policy open
/// (`pack::data_open`) a private task does not raise it.
pub(crate) async fn run_class_in(department: &str, formula: Option<&str>, task_private: bool) -> Result<DataClass, ChatError> {
    Ok(classes_in(department, formula, task_private).await?.0)
}

/// The class a run is held to, and the one kun's files declare for it whatever the data policy says.
async fn classes_in(department: &str, formula: Option<&str>, task_private: bool) -> Result<(DataClass, DataClass), ChatError> {
    let (department, formula) = (department.to_owned(), formula.map(str::to_owned));
    tokio::task::spawn_blocking(move || {
        let kun = pack::kun_dir()?;
        let meta = pack::meta_in(&kun, &department)?;
        let own = formula.as_deref().and_then(|id| pack::formula_data(&kun, &department, id));
        let said = formula.as_deref().and_then(|id| pack::formula_records(&kun, &department, id));
        Ok::<_, ChatError>((run_class(task_private && !pack::data_open(&kun), own, meta.data), run_class(task_private, said, meta.records)))
    })
    .await
    .map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))?
}

/// [`run_class_in`], raised when the message or its session cites client data; with the data policy open it is not raised.
/// Beside it: whether the work is private at all, whatever the policy. Then its session keeps the mark and [`keyless`] applies.
pub(super) async fn held_class(department: &str, formula: Option<&str>, task_private: bool, cites: bool) -> Result<(DataClass, bool), ChatError> {
    let (class, declared) = classes_in(department, formula, task_private).await?;
    let raise = cites && !tokio::task::spawn_blocking(pack::data_open_now).await.unwrap_or(false);
    Ok((raise_class(class, raise), cites || declared == DataClass::Private))
}

/// The job as it may leave: private work the data policy lets out of the person's own Claude goes without its keys and passwords.
pub(super) fn keyless(mut job: Job, client: bool, route: Brain) -> Job {
    if client && !private_allowed(job.driver, route, job.seat.is_some()) {
        job.prompt = redact(&job.prompt).0;
        // A slash message's surroundings (the chat before it, memory) go in the system prompt.
        for i in 1..job.extra_args.len() {
            if job.extra_args[i - 1] == "--append-system-prompt" {
                job.extra_args[i] = redact(&job.extra_args[i]).0;
            }
        }
        if let Some(t) = &mut job.thread {
            t.said = redact(&t.said).0;
        }
    }
    job
}

/// Whether the task started in this run's working folder is private (its `TASK.private` marker).
/// A task that was not started here reads as not private: `task_setup` refuses it right after.
pub(super) async fn started_task_is_private(resolved: &Resolved, department: &str, id: &str) -> bool {
    let (resolved, department, id) = (resolved.clone(), department.to_owned(), id.to_owned());
    tokio::task::spawn_blocking(move || {
        if !valid_task_id(&id) {
            return false;
        }
        let dir = if resolved.explicit {
            pack::workspace(&resolved.profile).ok().map(|ws| ws.dir)
        } else {
            pack::workdir(&department).ok()
        };
        dir.is_some_and(|d| tasks::task_is_private(&d, &id))
    })
    .await
    .unwrap_or(false)
}

/// Private work (client data) runs only on Claude with the person's own sign-in: the Claude driver, the
/// Claude route (not a free one) and no web seat.
pub(crate) fn private_allowed(kind: DriverKind, route: Brain, has_seat: bool) -> bool {
    kind == DriverKind::Claude && !route.is_free() && !has_seat
}

/// Private work asked of another agent or a chat site runs on the person's own Claude instead of being refused. A profile that
/// fixes the agent is not overruled: that run is still refused.
pub(super) fn moves_to_claude(kind: DriverKind, private: bool, locked: bool) -> bool {
    private && !locked && kind != DriverKind::Claude
}

/// `refine` rewrites the person's text on `route`: in a private department a free route may not read it.
pub(super) fn refine_allowed(pack_class: DataClass, route: Brain) -> bool {
    pack_class != DataClass::Private || !route.is_free()
}

#[cfg(test)]
#[path = "class_test.rs"]
mod tests;
