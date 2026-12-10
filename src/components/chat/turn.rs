//! What a turn runs as: the pack's route for it and the `route` trace event.

use crate::{
    driver::{DriverKind, Event, PermissionMode},
    pack::{self, DataClass},
};

use super::setup::RunSetup;
use super::types::ChatError;

/// What a turn runs as: the pack's route for it, or (old callers) the one the `mode` names.
///
/// `route` wins; with only a `mode`, `plan` / anything else pick the route of that id when the pack has
/// it (`plan` / `do` are what a bare `run` block derives); with neither, the turn is a plain auto run.
/// Only claude takes routes.
pub(super) fn resolve_turn(
    meta: &pack::PackMeta,
    kind: DriverKind,
    route: Option<&str>,
    mode: Option<&str>,
    free: bool,
    sub: Option<&str>,
) -> Result<(PermissionMode, Vec<String>, String), ChatError> {
    let legacy = PermissionMode::parse(mode);
    if kind != DriverKind::Claude {
        if let Some(id) = route.filter(|id| !meta.routes.iter().any(|r| r.id == *id)) {
            return Err(ChatError::BadRoute(id.to_owned()));
        }
        let permission = route
            .and_then(|id| meta.routes.iter().find(|r| r.id == id))
            .map_or(legacy, pack::Route::permission);
        return Ok((permission, Vec::new(), String::new()));
    }
    let found = match (route, mode) {
        (Some(id), _) => pack::find_route(meta, Some(id))
            .map_err(|_| ChatError::BadRoute(id.to_owned()))?,
        (None, Some(_)) => {
            let id = if legacy == PermissionMode::Plan { "plan" } else { "do" };
            meta.routes.iter().find(|r| r.id == id)
        }
        (None, None) => None,
    };
    Ok(found.map_or((legacy, Vec::new(), String::new()), |r| {
        let flags = pack::route_flags_for(r, free);
        // A selected sub hands a non-plan turn to its own agent; plan stays on the lead.
        let flags = pack::turn_agent(r, &meta.subs, sub).map_or(flags.clone(), |a| pack::with_agent(flags, &a));
        (r.permission(), flags, r.suffix.clone())
    }))
}

/// The route a turn runs as, by the same rule as [`resolve_turn`] (`route` wins, then the `mode`'s
/// `plan` / `do`); `None` when there is none. Used only to report it.
pub(super) fn turn_route<'a>(meta: &'a pack::PackMeta, route: Option<&str>, mode: Option<&str>) -> Option<&'a pack::Route> {
    match (route, mode) {
        (Some(id), _) => meta.routes.iter().find(|r| r.id == id),
        (None, Some(_)) => {
            let id = if PermissionMode::parse(mode) == PermissionMode::Plan { "plan" } else { "do" };
            meta.routes.iter().find(|r| r.id == id)
        }
        (None, None) => None,
    }
}

/// The value after `flag` in `[flag, value, …]` extras (the last one wins, as an override is appended).
fn flag_value(extras: &[String], flag: &str) -> Option<String> {
    extras.iter().rposition(|f| f == flag).and_then(|i| extras.get(i + 1)).cloned()
}

/// The `route` trace event of a turn: what is about to be spawned, from the prepared run.
#[allow(clippy::too_many_arguments)] // one field of the event each
pub(super) fn route_event(kind: DriverKind, route: Option<&str>, mode: Option<&str>, setup: &RunSetup, class: DataClass, context: Option<&str>) -> Event {
    let driver = serde_json::to_value(kind).ok().and_then(|v| v.as_str().map(str::to_owned)).unwrap_or_default();
    let route_id = route.map(str::to_owned).or_else(|| mode.map(|_| if PermissionMode::parse(mode) == PermissionMode::Plan { "plan".to_owned() } else { "do".to_owned() }));
    Event::Route {
        driver,
        route: route_id,
        lane: setup.lane.clone(),
        model: flag_value(&setup.extras, "--model"),
        effort: flag_value(&setup.extras, "--effort"),
        agent: flag_value(&setup.extras, "--agent"),
        permission: Some(setup.permission.flag().to_owned()),
        data_class: Some(if class == DataClass::Private { "private" } else { "own" }.to_owned()),
        context: context.map(str::to_owned),
    }
}
