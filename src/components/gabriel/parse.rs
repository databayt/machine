use serde_json::Value;

use super::types::{GabrielError, PlanOpened, PlanPreview, PlanResults, PlanStatus, StepChange};

// ── pure: parsing ───────────────────────────────────────────────────────────

/// The planner's answer is the last non-empty line of stdout; earlier lines may be noise.
fn last_json(stdout: &str) -> Result<Value, GabrielError> {
    let line = stdout.lines().rev().map(str::trim).find(|l| !l.is_empty()).ok_or_else(|| GabrielError::Parse("empty output".into()))?;
    serde_json::from_str(line).map_err(|e| GabrielError::Parse(e.to_string()))
}

fn errors_of(v: &Value) -> Vec<String> {
    let found: Vec<String> = v["errors"].as_array().map(|a| a.iter().filter_map(|e| e.as_str().map(str::to_owned)).collect()).unwrap_or_default();
    if found.is_empty() { vec!["the planner refused without saying why".into()] } else { found }
}

fn field<T: serde::de::DeserializeOwned + Default>(v: &Value, key: &str) -> Result<T, GabrielError> {
    match v.get(key) {
        None | Some(Value::Null) => Ok(T::default()),
        Some(x) => serde_json::from_value(x.clone()).map_err(|e| GabrielError::Parse(format!("{key}: {e}"))),
    }
}

/// What `parse_preview` found: the preview (with an empty `id`) and the exact steps array to save.
#[derive(Debug)]
pub(crate) struct Parsed {
    pub preview: PlanPreview,
    pub raw: Option<Value>,
}

/// A dry run's stdout. `ok:false` is a preview with the errors, not an `Err`.
pub(crate) fn parse_preview(stdout: &str) -> Result<Parsed, GabrielError> {
    let v = last_json(stdout)?;
    let ask: String = field(&v, "ask")?;
    let repo = v["repo"].as_str().map(str::to_owned);
    if v["ok"] != true {
        let preview = PlanPreview { ask, repo, errors: errors_of(&v), ..PlanPreview::default() };
        return Ok(Parsed { preview, raw: None });
    }
    let preview = PlanPreview { id: String::new(), ask, repo, steps: field(&v, "steps")?, order: field(&v, "order")?, errors: Vec::new() };
    let raw = v.get("raw").filter(|r| r.is_array()).cloned();
    Ok(Parsed { preview, raw })
}

/// An open run's stdout.
pub(crate) fn parse_opened(stdout: &str) -> Result<PlanOpened, GabrielError> {
    let v = last_json(stdout)?;
    if v["ok"] != true {
        return Err(GabrielError::Failed(errors_of(&v).join("; ")));
    }
    Ok(PlanOpened {
        parent: v["parent"].as_str().ok_or_else(|| GabrielError::Parse("no parent".into()))?.to_owned(),
        url: field(&v, "url")?,
        steps: field(&v, "steps")?,
    })
}

/// A change's stdout. `ok:false` is an answer with its reason, not an `Err`.
pub(crate) fn parse_change(stdout: &str) -> Result<StepChange, GabrielError> {
    serde_json::from_value(last_json(stdout)?).map_err(|e| GabrielError::Parse(e.to_string()))
}

/// A status run's stdout.
pub(crate) fn parse_results(stdout: &str) -> Result<PlanResults, GabrielError> {
    let v = last_json(stdout)?;
    if v["ok"] != true {
        return Err(GabrielError::Failed(errors_of(&v).join("; ")));
    }
    Ok(PlanResults { parent: field(&v, "parent")?, steps: field(&v, "steps")? })
}

pub(crate) fn parse_status(stdout: &str) -> Result<PlanStatus, GabrielError> {
    let v = last_json(stdout)?;
    if v["ok"] != true {
        return Err(GabrielError::Failed(errors_of(&v).join("; ")));
    }
    Ok(PlanStatus {
        parent: v["parent"].as_str().ok_or_else(|| GabrielError::Parse("no parent".into()))?.to_owned(),
        closed: field(&v, "closed")?,
        total: field(&v, "total")?,
        parent_closed: field(&v, "parentClosed")?,
        children: field(&v, "children")?,
    })
}
