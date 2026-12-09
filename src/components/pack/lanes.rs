use std::{collections::BTreeMap, fs, path::Path};

use serde_json::Value;

use super::{
    config::VALID_EFFORT,
    paths::valid_name,
    routes::valid_route_id,
    types::{RunMeta, RunSpec},
};

pub(super) fn valid_model(m: &str) -> bool {
    if m.to_ascii_lowercase().contains("fable") {
        return false;
    }
    if matches!(m, "opus" | "sonnet" | "haiku") {
        return true;
    }
    m.strip_prefix("claude-")
        .and_then(|r| r.split_once('-'))
        .is_some_and(|(fam, rest)| {
            matches!(fam, "opus" | "sonnet" | "haiku")
                && !rest.is_empty()
                && rest
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        })
}

fn parse_run_spec(turn: &str, v: Option<&Value>) -> Option<RunSpec> {
    let o = v?.as_object()?;
    let field = |key: &str, ok: &dyn Fn(&str) -> bool| {
        let raw = o.get(key)?.as_str()?;
        if ok(raw) {
            Some(raw.to_owned())
        } else {
            tracing::warn!("pack run.{turn}.{key}: invalid value dropped");
            None
        }
    };
    let spec = RunSpec {
        model: field("model", &valid_model),
        effort: field("effort", &|e| {
            matches!(e, "low" | "medium" | "high" | "xhigh" | "max")
        }),
        agent: field("agent", &valid_name),
    };
    (spec != RunSpec::default()).then_some(spec)
}

pub(super) fn parse_run(v: Option<&Value>) -> Option<RunMeta> {
    let v = v?;
    let run = RunMeta {
        plan: parse_run_spec("plan", v.get("plan")),
        work: parse_run_spec("work", v.get("work")),
    };
    (run != RunMeta::default()).then_some(run)
}

/// One engine lane: the model and effort a route resolves to (`engine.json` `lanes.<name>`).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct LaneSpec {
    pub model: Option<String>,
    pub effort: Option<String>,
}

/// The engine's lanes by name. A lane without a model (`script`) or with a rejected one (`fable`)
/// leaves that field to the route's own value.
pub type Lanes = BTreeMap<String, LaneSpec>;

/// Reads `lanes` out of `engine.json`'s text. Names starting with `$` are the file's own notes.
#[must_use]
pub fn parse_lanes(text: &str) -> Lanes {
    let Some(map) = serde_json::from_str::<Value>(text)
        .ok()
        .and_then(|v| v.get("lanes").cloned())
        .and_then(|v| v.as_object().cloned())
    else {
        return Lanes::new();
    };
    map.iter()
        .filter(|(name, _)| !name.starts_with('$') && valid_route_id(name))
        .filter_map(|(name, v)| {
            let o = v.as_object()?;
            let model = o
                .get("model")
                .and_then(Value::as_str)
                .filter(|m| valid_model(m))
                .map(str::to_owned);
            let effort = o
                .get("effort")
                .and_then(Value::as_str)
                .filter(|e| VALID_EFFORT.contains(e))
                .map(str::to_owned);
            Some((name.clone(), LaneSpec { model, effort }))
        })
        .collect()
}

/// `<kun>/.claude/engine.json`'s lanes; a missing or damaged file gives none (routes keep their own values).
#[must_use]
pub fn read_lanes(kun: &Path) -> Lanes {
    fs::read_to_string(kun.join(".claude/engine.json"))
        .map(|t| parse_lanes(&t))
        .unwrap_or_default()
}
