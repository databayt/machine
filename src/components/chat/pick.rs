//! What the person picked: the agent, the seat, the model and effort, and what Settings pins.

use std::path::PathBuf;

use crate::{
    driver::{self, DriverKind, PermissionMode},
    model::Brain,
    pack,
    profile::{CodeAccess, Resolved},
    settings::{self, ModelPolicy},
};

use super::setup::permission_for;
use super::types::{ChatError, RunPick, RunState};

/// The seat of a web run: required (and checked) for [`DriverKind::Web`], ignored otherwise.
pub(super) fn web_seat(kind: DriverKind, seat: Option<&str>) -> Result<Option<String>, ChatError> {
    if kind != DriverKind::Web {
        return Ok(None);
    }
    seat.filter(|s| crate::brainstorm::valid_seat_id(s))
        .map(|s| Some(s.to_owned()))
        .ok_or(ChatError::BadSeat)
}

/// The driver for a run: the profile's when it fixes one, else the request, else the saved default.
pub(super) fn pick_driver(
    resolved: &Resolved,
    requested: Option<DriverKind>,
    saved: DriverKind,
) -> DriverKind {
    if resolved.driver_locked {
        resolved.profile.driver
    } else {
        requested.unwrap_or(saved)
    }
}

/// A model and effort for one run, over its route's (`ask`'s `model` / `effort`, Settings' pin) for the
/// claude-like drivers, and the person's `pick` for the driver the chat chose.
#[derive(Debug, Clone, Default)]
pub(super) struct RunOverride {
    pub(super) model: Option<String>,
    pub(super) effort: Option<String>,
    /// The `pick`: it belongs to the driver the run was asked for, never to a rung of the ladder.
    pub(super) pick: Option<RunPick>,
    /// Folders the person tagged or attached (`ask`'s `dirs`, already checked): `--add-dir` for Claude. Every
    /// rung of the ladder keeps them; a bus child run never gets them.
    pub(super) dirs: Vec<PathBuf>,
    /// The worker is Claude Code as the person has it: none of the department route's agent, model or effort. The route's
    /// mode and what the person picked still hold.
    pub(super) plain: bool,
}

impl RunOverride {
    /// The override for a run of `kind`: the pick stays only when it was made for `kind` (a rung of the
    /// ladder, or the driver a profile locks, gets none of it).
    pub(super) fn for_driver(&self, kind: DriverKind) -> Self {
        Self { pick: self.pick.clone().filter(|p| p.driver == Some(kind)), ..self.clone() }
    }
}

/// The flags a run adds for its model and effort, as `--model` / `--effort` pairs ([`driver::args_for`] maps
/// them per agent). A claude-like driver takes the route's flags under Settings' pin and the formula's
/// pick, under the person's pick; every other agent takes the person's pick only, never Settings' pin,
/// a formula's or a route's (those name Claude's models). Pure.
pub(super) fn model_flags(kind: DriverKind, flags: Vec<String>, free: bool, over: &RunOverride) -> Vec<String> {
    let pick = over.pick.as_ref().filter(|p| p.driver == Some(kind));
    if kind.claude_like() {
        let flags = if over.plain { Vec::new() } else { flags };
        let flags = pack::with_override(flags, free, over.model.as_deref(), over.effort.as_deref());
        return pack::with_override(flags, free, pick.and_then(|p| p.model.as_deref()), pick.and_then(|p| p.effort.as_deref()));
    }
    let mut out = Vec::new();
    if let Some(m) = pick.and_then(|p| p.model.as_deref()).filter(|m| driver::valid_model_id(m)) {
        out.extend(["--model".to_owned(), m.to_owned()]);
    }
    if let Some(e) = pick.and_then(|p| p.effort.as_deref()).filter(|e| driver::valid_effort(e)) {
        out.extend(["--effort".to_owned(), e.to_owned()]);
    }
    out
}

/// A `pick` as `ask` keeps it: blanks are no choice, a model with an odd character or naming Fable rejects
/// the call (a bad argument, not a run that fails and climbs the ladder), an odd effort is dropped.
pub(super) fn clean_pick(pick: Option<RunPick>) -> Result<Option<RunPick>, ChatError> {
    let Some(pick) = pick else { return Ok(None) };
    let model = pick.model.map(|m| m.trim().to_owned()).filter(|m| !m.is_empty());
    if model.as_deref().is_some_and(|m| !driver::valid_model_id(m)) {
        return Err(ChatError::BadPick);
    }
    let effort = pick.effort.map(|e| e.trim().to_owned()).filter(|e| driver::valid_effort(e));
    Ok((model.is_some() || effort.is_some()).then_some(RunPick { driver: pick.driver, model, effort }))
}

pub(super) fn run_state_of(settings: &settings::Settings, resolved: &Resolved) -> RunState {
    RunState {
        driver: pick_driver(resolved, None, settings.driver),
        driver_locked: resolved.driver_locked,
        free_route: settings.brain.is_free().then(|| settings.brain.label().to_owned()),
        pinned_model: settings.model_policy.pinned().map(str::to_owned),
        permission: permission_for(PermissionMode::Auto, settings.permission, DriverKind::Claude, resolved.profile.access.code),
        bypass_allowed: resolved.profile.access.code != CodeAccess::Read,
    }
}

/// The model a run uses once Settings → Model has its say: a fixed policy (Opus or Sonnet 5.5) overrides the
/// formula's and the route's model; `auto` leaves the formula's pick (the route's flags stand otherwise).
/// Never Fable: the policy only ever names `opus` or `sonnet`, and a formula's Fable pick is dropped later.
pub(super) fn policy_model(policy: ModelPolicy, formula: Option<String>) -> Option<String> {
    policy.pinned().map(str::to_owned).or(formula)
}

/// The route a turn runs on: the chat's own choice (`/free`, `/paid`), else Settings'. `free` takes Settings' free route
/// when it is ready, else the first ready one; `paid` is Claude and ends a session's earlier fallback. `Err` is the line
/// when no free route is ready.
pub(super) fn route_choice(pay: Option<&str>, settings: Brain, ready: &[Brain], session: Option<&str>, arabic: bool) -> Result<Brain, String> {
    match pay {
        Some("free") => ready.iter().copied().filter(|b| b.is_free()).min_by_key(|b| *b != settings).ok_or_else(|| {
            if arabic { "لا يوجد مسار مجاني جاهز. افتح الإعدادات ← النموذج لإعداد واحد.".to_owned() } else { "No free route is ready. Open Settings → Model to set one up.".to_owned() }
        }),
        Some("paid") => {
            if let Some(id) = session {
                crate::model::fallback_clear(id);
            }
            Ok(Brain::Claude)
        }
        _ => Ok(settings),
    }
}

/// [`route_choice`] with the ready routes looked up, only for `/free`.
pub(super) async fn route_for(pay: Option<&str>, settings: Brain, session: Option<&str>, arabic: bool) -> Result<Brain, String> {
    let ready = if pay == Some("free") { super::run::ready_routes().await } else { Vec::new() };
    route_choice(pay, settings, &ready, session, arabic)
}
