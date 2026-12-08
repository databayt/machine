use std::{
    collections::VecDeque,
    sync::{Arc, Mutex, PoisonError},
};

use tauri::{AppHandle, Runtime};

use super::{
    config::REPAIR_TAIL,
    run::publish_from,
    types::{InstallEvent, RepairState},
    validation::{clip, valid_step_id},
};
use crate::readiness::RepairOutcome;

/// Whether a failed step goes to the repair brain: the brain's own steps never do (it is the repairer), and an
/// id must be well formed. A person's step is refused by `readiness::repair_step` itself.
#[must_use]
pub fn should_repair(id: &str) -> bool {
    valid_step_id(id) && id != "brain" && !id.starts_with("brain.")
}
/// What the row shows once a repair outcome is in. `still_failing` is the step's probe after the repair.
#[must_use]
pub fn repair_view(outcome: &RepairOutcome, still_failing: bool) -> Option<RepairState> {
    match outcome {
        RepairOutcome::Ran { .. } if still_failing => Some(RepairState::Gave { message: "Kun's AI worked on this; it is checked again when the install ends.".to_owned() }),
        RepairOutcome::Ran { .. } => Some(RepairState::Fixed),
        RepairOutcome::Failed { message } => Some(RepairState::Gave { message: clip(message.lines().last().unwrap_or_default(), 300) }),
        // Nobody tried (no brain, a person's step, already tried): the plain failure text stands.
        RepairOutcome::Skipped { .. } | RepairOutcome::NoBrain => None,
    }
}
/// The end of the run's log and the repairs running beside it; dropping it (a cancel, a failure) stops them.
pub(super) struct Hub<R: Runtime> {
    app: AppHandle<R>,
    tail: Mutex<VecDeque<String>>,
    handles: Mutex<Vec<tauri::async_runtime::JoinHandle<()>>>,
}
impl<R: Runtime> Hub<R> {
    pub(super) fn new(app: AppHandle<R>) -> Arc<Self> {
        Arc::new(Self { app, tail: Mutex::new(VecDeque::new()), handles: Mutex::new(Vec::new()) })
    }

    /// Keeps the last lines any script printed.
    pub(super) fn log(&self, line: &str) {
        let mut tail = self.tail.lock().unwrap_or_else(PoisonError::into_inner);
        if !line.trim().is_empty() {
            tail.push_back(clip(line, 300));
        }
        while tail.len() > REPAIR_TAIL {
            tail.pop_front();
        }
    }

    fn tail_text(&self) -> String {
        self.tail.lock().unwrap_or_else(PoisonError::into_inner).iter().cloned().collect::<Vec<_>>().join("\n")
    }

    /// A failed step goes to the repair brain while the run goes on.
    pub(super) fn on_event(self: &Arc<Self>, event: &InstallEvent) {
        let InstallEvent::StepFail { id, .. } = event else { return };
        if !should_repair(id) {
            return;
        }
        let (hub, id) = (self.clone(), id.clone());
        let handle = tauri::async_runtime::spawn(async move { hub.repair(&id).await });
        self.handles.lock().unwrap_or_else(PoisonError::into_inner).push(handle);
    }

    async fn repair(&self, id: &str) {
        let say = |state: Option<RepairState>| publish_from(&self.app, "user", &InstallEvent::Repair { id: id.to_owned(), state });
        say(Some(RepairState::Fixing));
        let outcome = crate::readiness::repair_step(id, &self.tail_text()).await;
        // No proof yet that it held: during the install the readiness state is often missing (kun not cloned) or
        // stale, and `step_failing` reads "not failing" for both. Only a later STEP_OK:<id> marks the row fixed;
        // the doctor after DONE gives the verdict for the rest.
        let still_failing = true;
        // A STEP_OK that arrived meanwhile already marked the row; `apply` keeps a held step held.
        say(repair_view(&outcome, still_failing));
    }
}

impl<R: Runtime> Drop for Hub<R> {
    fn drop(&mut self) {
        for h in self.handles.lock().unwrap_or_else(PoisonError::into_inner).drain(..) {
            h.abort();
        }
    }
}
