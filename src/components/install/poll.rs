use super::{
    config::{LOAD_TICKS, STEP_TICKS, STUCK_TICKS},
    types::TaskKind,
    validation::clip,
};

/// What a poll of the task page said.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TaskState {
    pub kind: TaskKind,
    pub detail: String,
}
/// `{state, detail}` from the page's JSON; an unknown state counts as still loading.
#[must_use]
pub fn task_state_from(v: &serde_json::Value) -> TaskState {
    let kind = match v.get("state").and_then(|s| s.as_str()) {
        Some("needs-input") => TaskKind::NeedsInput,
        Some("your-turn") => TaskKind::YourTurn,
        Some("done") => TaskKind::Done,
        Some("error") => TaskKind::Error,
        _ => TaskKind::Loading,
    };
    TaskState { kind, detail: clip(v.get("detail").and_then(|d| d.as_str()).unwrap_or(""), 300) }
}
/// What the loop does after a poll.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    /// Nothing; look again in a second.
    Wait,
    /// Call `step({code})`: the adapter can act (fill the code, press Continue).
    Step,
    /// A person must act: bring the window forward and show this line.
    Front(String),
    /// The page is done: close it.
    Close,
    /// Give up on the page (the line says why); the person can still type the code themselves.
    Fail(String),
}
/// The poll state machine. Feed it each answer (`None` when the page did not answer).
#[derive(Debug, Default)]
pub struct Poll {
    last: Option<TaskKind>,
    last_detail: String,
    loading: u32,
    needs_input: u32,
}

impl Poll {
    pub fn next(&mut self, seen: Option<&TaskState>) -> Action {
        let Some(seen) = seen else {
            self.loading += 1;
            return if self.loading >= LOAD_TICKS { Action::Fail("the sign-in page did not load".to_owned()) } else { Action::Wait };
        };
        let changed = self.last != Some(seen.kind) || self.last_detail != seen.detail;
        if self.last != Some(seen.kind) {
            self.loading = 0;
            self.needs_input = 0;
        }
        self.last = Some(seen.kind);
        self.last_detail.clone_from(&seen.detail);
        match seen.kind {
            TaskKind::Loading => {
                self.loading += 1;
                if self.loading >= LOAD_TICKS { Action::Fail("the sign-in page did not load".to_owned()) } else { Action::Wait }
            }
            TaskKind::NeedsInput => {
                self.needs_input += 1;
                if self.needs_input <= STEP_TICKS {
                    Action::Step
                } else if self.needs_input >= STUCK_TICKS {
                    Action::Fail("the sign-in page did not move on".to_owned())
                } else {
                    Action::Wait
                }
            }
            TaskKind::YourTurn if changed => Action::Front(seen.detail.clone()),
            TaskKind::YourTurn => Action::Wait,
            TaskKind::Done => Action::Close,
            TaskKind::Error => Action::Fail(if seen.detail.is_empty() { "the sign-in page reported an error".to_owned() } else { seen.detail.clone() }),
        }
    }
}
