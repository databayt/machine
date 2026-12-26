use super::{
    bus_parse::agent_id,
    bus_types::{Mode, Target},
    config::{HUB_PERSON_ONLY, HUB_SEAT},
};
use crate::{
    model::Brain,
    driver::{DriverKind, PermissionMode},
};

/// What the app knows about one run it started. Never read from a request.
#[derive(Debug, Clone)]
pub struct RunRecord {
    /// The run's own job id.
    pub job_id: String,
    /// The chat run at the root: its own for a chat run, the caller's for a child.
    pub root_job: String,
    pub private: bool,
    pub mode: PermissionMode,
    pub driver: DriverKind,
    /// The route the chat run was configured on (a private run needs the person's own Claude).
    pub route: Brain,
    /// The agent a profile fixes, when it does.
    pub locked: Option<DriverKind>,
    pub cwd: String,
    /// The profile workspace's settings file (its deny rules), when the run works there: a called Claude gets it too.
    pub settings: Option<String>,
    /// 0 for a chat run, 1 for a run the bus started.
    pub depth: u8,
}

/// What the chat knows about a run before it starts (the part a run record cannot read from the job).
#[derive(Debug, Clone)]
pub struct CallerCtx {
    pub private: bool,
    pub locked: Option<DriverKind>,
    pub route: Brain,
    pub root_job: String,
    /// The profile workspace: its folder and its settings file. It counts for a run that works in that folder (a
    /// fallback agent may, when the first attempt was in a repo's clone).
    pub workspace: Option<(String, String)>,
}

pub(super) fn refused(why: &str) -> String {
    format!("refused: {why}")
}

/// Whether `rec` may make a request for `target` in `mode`. Pure: the whole rule table.
///
/// # Errors
/// A `refused:` sentence when a rule says no.
pub fn judge(rec: Option<&RunRecord>, target: &Target, mode: Mode) -> Result<(), String> {
    let Some(rec) = rec else {
        return Err(refused("no run behind this request (Kun Machine did not start it, or it has ended)"));
    };
    match target {
        Target::Chat => Ok(()),
        Target::Image(seat) if seat == HUB_SEAT => Err(refused(HUB_PERSON_ONLY)),
        Target::Seat | Target::Image(_) => {
            if rec.private {
                return Err(refused("this is private work, so it stays on Claude"));
            }
            Ok(())
        }
        Target::Agent(kind) => {
            if rec.depth >= 1 {
                return Err(refused("an agent that was called cannot call another agent"));
            }
            if rec.private && (*kind != DriverKind::Claude || !crate::chat::private_allowed(DriverKind::Claude, rec.route, false)) {
                return Err(refused("this is private work, so it stays on Claude"));
            }
            if let Some(locked) = rec.locked
                && locked != *kind
            {
                return Err(refused(&format!("this computer's profile fixes {}, so only {} may be called", agent_id(locked), agent_id(locked))));
            }
            match (mode, *kind) {
                (Mode::Work, _) if rec.mode.plans() => Err(refused("a run in plan mode cannot ask another agent to work")),
                (Mode::Review, DriverKind::Hermes) => Err(refused("hermes has no read-only mode: ask it for mode work")),
                _ => Ok(()),
            }
        }
    }
}
