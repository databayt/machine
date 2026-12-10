use serde::Deserialize;
use serde_json::Value;

use super::{
    config::{MAX_ROUTES, MAX_SUFFIX_CHARS, VALID_EFFORT},
    lanes::{Lanes, valid_model},
    types::{PackError, PackMeta, Route, RunMeta, RunSpec, Sub},
};

/// One `routes[]` entry as written; parsed per entry so a bad one is skipped, not fatal.
#[derive(Debug, Default, Deserialize)]
struct RawRoute {
    #[serde(default)]
    id: String,
    #[serde(default, alias = "labelAr")]
    label_ar: String,
    #[serde(default, alias = "labelEn")]
    label_en: String,
    #[serde(default, alias = "descriptionAr")]
    description_ar: String,
    #[serde(default, alias = "descriptionEn")]
    description_en: String,
    #[serde(default)]
    icon: Option<String>,
    #[serde(default)]
    mode: String,
    #[serde(default)]
    lane: Option<String>,
    #[serde(default)]
    model: Option<String>,
    #[serde(default)]
    effort: Option<String>,
    #[serde(default)]
    agent: Option<String>,
    #[serde(default)]
    suffix: Option<String>,
}

pub(super) fn valid_route_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 32
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn valid_agent(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// One route from its raw form; `None` (with a warning) when any field is invalid. A `lane` that
/// `lanes` knows sets the model and effort, over the route's own.
pub(super) fn parse_route(v: &Value, lanes: &Lanes) -> Option<Route> {
    let r: RawRoute = serde_json::from_value(v.clone()).ok()?;
    let drop = |why: &str| {
        tracing::warn!("pack route `{}` dropped: {why}", r.id);
        None
    };
    if !valid_route_id(&r.id) {
        return drop("bad id");
    }
    if !matches!(r.mode.as_str(), "plan" | "auto") {
        return drop("mode must be plan or auto");
    }
    if r.model.as_deref().is_some_and(|m| !valid_model(m)) {
        return drop("invalid model");
    }
    if r.effort.as_deref().is_some_and(|e| !VALID_EFFORT.contains(&e)) {
        return drop("invalid effort");
    }
    if r.agent.as_deref().is_some_and(|a| !valid_agent(a)) {
        return drop("invalid agent");
    }
    if r.lane.as_deref().is_some_and(|l| !valid_route_id(l)) {
        return drop("invalid lane");
    }
    let lane = r.lane.as_deref().and_then(|l| lanes.get(l));
    let model = lane.and_then(|l| l.model.clone()).or_else(|| r.model.clone());
    let effort = lane.and_then(|l| l.effort.clone()).or_else(|| r.effort.clone());
    let suffix = r.suffix.as_deref().map_or("", str::trim);
    if suffix.chars().count() > MAX_SUFFIX_CHARS {
        return drop("suffix too long");
    }
    let label = |s: String| if s.trim().is_empty() { r.id.clone() } else { s };
    Some(Route {
        label_ar: label(r.label_ar.clone()),
        label_en: label(r.label_en.clone()),
        description_ar: r.description_ar.clone(),
        description_en: r.description_en.clone(),
        icon: r.icon.clone().filter(|i| !i.trim().is_empty()),
        mode: r.mode.clone(),
        lane: r.lane.clone(),
        model,
        effort,
        agent: r.agent.clone(),
        suffix: suffix.to_owned(),
        id: r.id.clone(),
    })
}

fn derived_route(id: &str, en: &str, ar: &str, mode: &str, spec: Option<&RunSpec>) -> Route {
    let spec = spec.cloned().unwrap_or_default();
    Route {
        id: id.to_owned(),
        label_ar: ar.to_owned(),
        label_en: en.to_owned(),
        description_ar: String::new(),
        description_en: String::new(),
        icon: None,
        mode: mode.to_owned(),
        lane: None,
        model: spec.model,
        effort: spec.effort,
        agent: spec.agent,
        suffix: String::new(),
    }
}

/// The pack's routes: its valid `routes` (unique ids, at most [`MAX_ROUTES`]); with none declared, a
/// pack that has a `run` block gets `plan` and `do` derived from it. Plus the default route id.
pub(super) fn parse_routes(
    raw: &[Value],
    default: Option<&str>,
    run: Option<&RunMeta>,
    lanes: &Lanes,
) -> (Vec<Route>, Option<String>) {
    let mut routes: Vec<Route> = Vec::new();
    for route in raw.iter().filter_map(|v| parse_route(v, lanes)) {
        if routes.len() < MAX_ROUTES && !routes.iter().any(|r| r.id == route.id) {
            routes.push(route);
        }
    }
    let mut default = default.map(str::to_owned);
    if raw.is_empty()
        && let Some(run) = run
    {
        routes = vec![
            derived_route("plan", "Plan first", "خطة أولاً", "plan", run.plan.as_ref()),
            derived_route("do", "Do it now", "نفّذ الآن", "auto", run.work.as_ref()),
        ];
        default = Some("plan".to_owned());
    }
    let default = default
        .filter(|d| routes.iter().any(|r| &r.id == d))
        .or_else(|| routes.first().map(|r| r.id.clone()));
    (routes, default)
}

/// The Claude flags a route gets: `--model`, `--effort`, `--agent` (those present).
#[must_use]
pub fn route_flags(route: &Route) -> Vec<String> {
    route_flags_for(route, false)
}

/// [`route_flags`] for a run on a free model route: the pack's `--model` names a Claude model, which a
/// proxy cannot serve, so it is left out (`free`); effort and agent still apply.
#[must_use]
pub fn route_flags_for(route: &Route, free: bool) -> Vec<String> {
    let mut a = Vec::new();
    for (flag, val) in [
        ("--model", &route.model),
        ("--effort", &route.effort),
        ("--agent", &route.agent),
    ] {
        if flag == "--model" && free {
            continue;
        }
        if let Some(v) = val {
            a.extend([flag.to_owned(), v.clone()]);
        }
    }
    a
}

/// `flags` with a one-run model and effort laid over them: the composer chip's pick or a formula's own.
/// A model must be a Claude model the pack would accept (never Fable) and is ignored on a free route, whose
/// proxy picks the model; an effort must be a known level. Anything invalid is dropped, never an error.
#[must_use]
pub fn with_override(mut flags: Vec<String>, free: bool, model: Option<&str>, effort: Option<&str>) -> Vec<String> {
    let mut set = |flag: &str, val: &str| {
        if let Some(i) = flags.iter().position(|f| f == flag).filter(|i| i + 1 < flags.len()) {
            val.clone_into(&mut flags[i + 1]);
        } else {
            flags.extend([flag.to_owned(), val.to_owned()]);
        }
    };
    if let Some(m) = model.filter(|m| !free && valid_model(m)) {
        set("--model", m);
    }
    if let Some(e) = effort.filter(|e| VALID_EFFORT.contains(e)) {
        set("--effort", e);
    }
    flags
}

/// The agent a turn runs as. A route with no agent stays without one, and a `plan` route stays on the lead.
/// On any other route, a selected sub hands the turn to the sub's agent: the pack's `agent` for it, else the sub's name.
#[must_use]
pub fn turn_agent(route: &Route, subs: &[Sub], sub: Option<&str>) -> Option<String> {
    let lead = route.agent.as_ref()?;
    let Some(name) = sub.filter(|_| route.mode != "plan") else { return Some(lead.clone()) };
    let own = subs.iter().find(|s| s.name == name).and_then(|s| s.agent.as_deref()).unwrap_or(name);
    Some(if valid_agent(own) { own.to_owned() } else { lead.clone() })
}

/// `flags` with its `--agent` value set to `agent` (added when absent).
#[must_use]
pub fn with_agent(mut flags: Vec<String>, agent: &str) -> Vec<String> {
    match flags.iter().position(|f| f == "--agent").filter(|i| i + 1 < flags.len()) {
        Some(i) => agent.clone_into(&mut flags[i + 1]),
        None => flags.extend(["--agent".to_owned(), agent.to_owned()]),
    }
    flags
}

/// The route a request names: no id gives the pack's default (none when it has no routes); an id the
/// pack does not declare is an error.
///
/// # Errors
/// [`PackError::UnknownRoute`] for an unknown id.
pub fn find_route<'a>(meta: &'a PackMeta, id: Option<&str>) -> Result<Option<&'a Route>, PackError> {
    match id {
        Some(id) => meta
            .routes
            .iter()
            .find(|r| r.id == id)
            .map(Some)
            .ok_or_else(|| PackError::UnknownRoute(id.to_owned())),
        None => Ok(meta
            .default_route
            .as_deref()
            .and_then(|d| meta.routes.iter().find(|r| r.id == d))),
    }
}
