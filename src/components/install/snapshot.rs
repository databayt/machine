use std::collections::BTreeMap;

use serde::Serialize;
use ts_rs::TS;

use super::{
    config::{GITHUB_TASK, PHASES},
    tasks::task_for_driver,
    types::{AuthView, InstallEvent, Item, OrgStatus, PhaseView, Pick, RepairState, Stage, TaskKind, TaskView},
};

/// Everything the screen shows, rebuilt from the events; `install_state` hands it back after a reload.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct InstallSnapshot {
    pub running: bool,
    pub stage: Stage,
    /// The latest phase to start (one of [`PHASES`]), empty before any.
    pub phase: String,
    pub label: String,
    /// Every phase that started, in checklist order.
    pub phases: Vec<PhaseView>,
    pub items: Vec<Item>,
    pub touches: u32,
    pub code: Option<String>,
    pub login: Option<String>,
    pub org: Option<OrgStatus>,
    /// Task pages that need the person right now.
    pub tasks: Vec<TaskView>,
    pub auth: Option<AuthView>,
    /// Drivers that can run headless now.
    pub brain: Vec<String>,
    /// The saved answer to "Which AI do you use?".
    pub pick: Option<Pick>,
    /// A run was cut short by a restart: the screen starts it again by itself.
    pub resume: bool,
    pub failure: Option<String>,
    /// Which script printed each phase last, so a step lands in its own phase when lanes run side by side.
    #[serde(skip)]
    #[ts(skip)]
    pub(super) lane_phase: BTreeMap<String, String>,
}
impl InstallSnapshot {
    /// Folds one event in (from the bootstrap script).
    pub fn apply(&mut self, event: &InstallEvent) {
        self.apply_in("user", event);
    }

    /// Folds one event in; `lane` is the script it came from (`brain`, `privileged`, `user`).
    pub fn apply_in(&mut self, lane: &str, event: &InstallEvent) {
        match event {
            InstallEvent::Stage { stage } => self.stage = *stage,
            InstallEvent::Progress { phase, label } => {
                self.lane_phase.insert(lane.to_owned(), phase.clone());
                self.phase.clone_from(phase);
                self.label.clone_from(label);
                match self.phases.iter_mut().find(|p| &p.phase == phase) {
                    Some(p) => p.label.clone_from(label),
                    None => self.phases.push(PhaseView { phase: phase.clone(), label: label.clone() }),
                }
                self.phases.sort_by_key(|p| phase_rank(&p.phase));
            }
            InstallEvent::StepOk { id } => {
                let phase = self.phase_for(lane, id);
                self.put(id, &phase, true, None);
            }
            InstallEvent::StepFail { id, message } => {
                let phase = self.phase_for(lane, id);
                self.put(id, &phase, false, Some(message.clone()));
                if let Some(driver) = id.strip_prefix("brain.") {
                    self.clear_sign_in(driver);
                }
            }
            InstallEvent::BrainReady { driver } => {
                if !self.brain.contains(driver) {
                    self.brain.push(driver.clone());
                }
                self.clear_sign_in(driver);
            }
            InstallEvent::Auth { task, url, code } => {
                self.auth = Some(AuthView { task: task.clone(), url: url.clone(), code: code.clone() });
            }
            InstallEvent::GhCode { code } => self.code = Some(code.clone()),
            InstallEvent::GhDone { login } => {
                self.login = Some(login.clone());
                self.code = None;
                self.tasks.retain(|t| t.id != GITHUB_TASK);
            }
            InstallEvent::Org { status } => self.org = Some(*status),
            InstallEvent::Touch { .. } => self.touches += 1,
            InstallEvent::Task { id, state, detail } => {
                self.tasks.retain(|t| &t.id != id);
                if matches!(state, TaskKind::YourTurn | TaskKind::Error) {
                    self.tasks.push(TaskView { id: id.clone(), state: *state, detail: detail.clone() });
                }
            }
            InstallEvent::Repair { id, state } => {
                if let Some(row) = self.items.iter_mut().find(|i| &i.id == id)
                    && !row.ok
                {
                    row.repair.clone_from(state);
                    if matches!(state, Some(RepairState::Fixed)) {
                        row.ok = true;
                        row.message = None;
                    }
                }
            }
            InstallEvent::Done => {
                self.stage = Stage::Done;
                self.running = false;
                self.tasks.clear();
                self.auth = None;
                self.failure = None;
                self.resume = false;
            }
            InstallEvent::Failed { message } => {
                self.stage = Stage::Failed;
                self.running = false;
                self.tasks.clear();
                self.failure = Some(message.clone());
                self.resume = false;
            }
        }
    }

    /// The driver's sign-in is over (signed in, or given up): its link, code and page go.
    fn clear_sign_in(&mut self, driver: &str) {
        if let Some(task) = task_for_driver(driver) {
            self.tasks.retain(|t| t.id != task);
            if self.auth.as_ref().is_some_and(|a| a.task == task) {
                self.auth = None;
            }
        }
    }

    /// The phase a step belongs to: `brain.*` is always the brain's; else the last phase its script printed.
    fn phase_for(&self, lane: &str, id: &str) -> String {
        if id == "brain" || id.starts_with("brain.") {
            return "brain".to_owned();
        }
        self.lane_phase.get(lane).cloned().unwrap_or_else(|| match lane {
            "brain" => "brain".to_owned(),
            "privileged" => "privileged".to_owned(),
            _ => "foundation".to_owned(),
        })
    }

    fn put(&mut self, id: &str, phase: &str, ok: bool, message: Option<String>) {
        match self.items.iter_mut().find(|i| i.id == id) {
            Some(old) => {
                old.ok = ok;
                old.message = message;
                // A step that was being repaired and now holds says so.
                if ok && matches!(old.repair, Some(RepairState::Fixing | RepairState::Gave { .. })) {
                    old.repair = Some(RepairState::Fixed);
                }
            }
            None => self.items.push(Item { id: id.to_owned(), ok, message, phase: phase.to_owned(), repair: None }),
        }
    }

    /// Whether the person is needed on a sign-in right now (a page's your-turn line, or a link and code to use).
    #[must_use]
    pub fn needs_person(&self) -> bool {
        !self.tasks.is_empty() || self.auth.is_some()
    }
}
/// The position of a phase in the checklist; unknown names go last.
#[must_use]
pub fn phase_rank(phase: &str) -> usize {
    PHASES.iter().position(|p| *p == phase).unwrap_or(PHASES.len())
}
