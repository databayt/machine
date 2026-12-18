//! The two blocks a new Claude-route chat opens with, rendered before the run is built: the awareness block (sprint,
//! own task, lead, who is online) and the memory block (pinned facts, then what the first message recalls from this
//! computer's own memory). Neither ever reaches a web seat or a resumed chat: `aware::allowed` gates both.

use super::prompt::aware_for;
use crate::{
    driver::DriverKind,
    gabriel::aware::{self, Aware},
    model::Brain,
};

/// The awareness a job may carry.
#[derive(Default)]
pub(super) struct AwareBlocks {
    /// With the person's own task and who is online: Claude on the person's own plan only.
    pub(super) own: Option<String>,
    /// The sprint and the lead, from kun's public files: any agent that runs here, never a web seat.
    pub(super) public: Option<String>,
}

impl AwareBlocks {
    /// The block for a job of `kind` on `route`: the full one where it is allowed, else the public one. A resumed session
    /// already has its block.
    pub(super) fn pick(&self, kind: DriverKind, route: Brain, is_new: bool) -> Option<&str> {
        let public = self.public.as_deref().filter(|_| is_new && kind != DriverKind::Web);
        aware_for(self.own.as_deref(), kind, route, false, is_new, true).or(public)
    }
}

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
) -> (AwareBlocks, Option<String>) {
    let public = if setting && is_new && !has_seat {
        let (dept, me) = (dept.to_owned(), login.to_owned());
        tokio::task::spawn_blocking(move || crate::gabriel::company::public_block(&dept, &me)).await.ok().flatten()
    } else {
        None
    };
    let own = match aware {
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
    (AwareBlocks { own, public }, memory_block)
}
