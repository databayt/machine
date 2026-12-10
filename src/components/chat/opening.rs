//! The two blocks a new Claude-route chat opens with, rendered before the run is built: the awareness block (sprint,
//! own task, lead, who is online) and the memory block (pinned facts, then what the first message recalls from this
//! computer's own memory). Neither ever reaches a web seat or a resumed chat: `aware::allowed` gates both.

use crate::{
    driver::DriverKind,
    gabriel::aware::{self, Aware},
    model::Brain,
};

#[allow(clippy::too_many_arguments)] // the gate's inputs, one per argument, as ask_turn holds them
/// `(awareness, memory)`. `setting` is the awareness switch; memory has none of its own yet, so it ignores it.
pub(super) async fn opening_blocks(
    aware: Option<Aware>,
    kind: DriverKind,
    has_seat: bool,
    is_new: bool,
    setting: bool,
    dept: &str,
    login: &str,
    prompt: &str,
) -> (Option<String>, Option<String>) {
    let aware_block = match aware {
        Some(a) if aware::allowed(kind, Brain::Claude, has_seat, is_new, setting) => {
            let a = aware::with_dept(a, dept);
            let (dept, me) = (a.dept.clone(), login.to_owned());
            let lead = tokio::task::spawn_blocking(move || aware::lead_from_kun(&dept, &me))
                .await
                .ok()
                .flatten();
            aware::render(&aware::with_lead(a, lead))
        }
        _ => None,
    };
    let memory_block = if aware::allowed(kind, Brain::Claude, has_seat, is_new, true) {
        let (first, dept) = (prompt.to_owned(), dept.to_owned());
        tokio::task::spawn_blocking(move || {
            crate::memory::inject::block(&first, Some(dept.as_str()).filter(|d| !d.is_empty()))
        })
        .await
        .ok()
        .flatten()
    } else {
        None
    };
    (aware_block, memory_block)
}
