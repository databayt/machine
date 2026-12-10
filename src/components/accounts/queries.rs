use std::{fs, path::Path, time::Duration};

use serde_json::Value;

use super::{
    config::{PLAN_TIMEOUT, RECIPES, SCRIPT, STATES, STATUS_TIMEOUT, TEXT_MAX},
    types::{AccountRow, AccountsError, PlanItem, PlanSection, PlanView, RecipeRow, StatusView},
    validation::valid_id,
};
use crate::server::{Call, Program, RunOut, Runner};

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).map(str::to_owned).filter(|s| !s.is_empty())
}

fn clip(s: &str) -> String {
    s.chars().filter(|c| !c.is_control()).take(TEXT_MAX).collect()
}

// ---------------------------------------------------------------- recipes

fn parse_recipe(v: &Value) -> Option<RecipeRow> {
    let id = text(v, "id").filter(|i| valid_id(i))?;
    let owners = v
        .get("owners")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).filter(|o| matches!(*o, "org" | "person" | "brand")).map(str::to_owned).collect())
        .unwrap_or_default();
    Some(RecipeRow {
        title: text(v, "title").unwrap_or_else(|| id.clone()),
        category: text(v, "category").unwrap_or_else(|| "other".to_owned()),
        cost: text(v, "cost").unwrap_or_default(),
        owners,
        id,
    })
}

/// One recipe from the text of its file; a file that is not a recipe is None.
#[must_use]
pub fn parse_recipe_text(s: &str) -> Option<RecipeRow> {
    parse_recipe(&serde_json::from_str::<Value>(s).ok()?)
}

/// Every recipe in `<kun>/.claude/accounts/services`, by category then title. Files that are not recipes are left out.
#[must_use]
pub fn recipes_in(kun: &Path) -> Vec<RecipeRow> {
    let mut out: Vec<RecipeRow> = fs::read_dir(kun.join(RECIPES))
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .filter_map(|p| fs::read_to_string(p).ok())
        .filter_map(|s| parse_recipe_text(&s))
        .collect();
    out.sort_by(|a, b| (&a.category, &a.title).cmp(&(&b.category, &b.title)));
    out.dedup_by(|a, b| a.id == b.id);
    out
}

// ---------------------------------------------------------------- status

/// Reads `status --json`: `{ rows, unrecorded }`. Unknown fields are ignored and missing ones empty; anything that is
/// not that object is None. `recipes` supplies each row's title and category.
#[must_use]
pub fn parse_status(out: &str, recipes: &[RecipeRow]) -> Option<StatusView> {
    let whole = serde_json::from_str::<Value>(out.trim()).ok().filter(Value::is_object)?;
    let rows = whole
        .get("rows")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|r| parse_row(r, recipes)).collect())
        .unwrap_or_default();
    let unrecorded = whole
        .get("unrecorded")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).filter(|i| valid_id(i)).map(str::to_owned).collect())
        .unwrap_or_default();
    Some(StatusView { rows, unrecorded })
}

fn parse_row(v: &Value, recipes: &[RecipeRow]) -> Option<AccountRow> {
    let service = text(v, "service").map(|s| clip(&s))?;
    let recipe = text(v, "recipe").filter(|r| valid_id(r));
    let found = recipe.as_deref().and_then(|id| recipes.iter().find(|r| r.id == id));
    let state = match text(v, "state").as_deref() {
        Some("ok") => "ok",
        Some("keys-missing" | "missing") => "missing",
        Some("expiring") => "expiring",
        Some("unrecorded") => "unrecorded",
        _ => "unknown",
    };
    debug_assert!(state == "unknown" || STATES.contains(&state));
    let pointers = v.get("pointers").and_then(Value::as_object);
    let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
    Some(AccountRow {
        service,
        title: found.map(|r| r.title.clone()),
        category: found.map(|r| r.category.clone()),
        recipe,
        state: state.to_owned(),
        keys_present: count(pointers.map_or(0, |p| p.values().filter(|x| x.as_bool() == Some(true)).count())),
        keys_total: count(pointers.map_or(0, serde_json::Map::len)),
        renew_at: text(v, "renewAt").map(|s| clip(&s)),
    })
}

// ---------------------------------------------------------------- plan

fn gate_of(s: &str) -> Option<String> {
    if s.contains("[OWNER") {
        Some("owner".to_owned())
    } else if s.contains("[YOU]") {
        Some("you".to_owned())
    } else {
        None
    }
}

fn texts(v: &Value, key: &str) -> Vec<String> {
    v.get(key).and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).map(clip).collect()).unwrap_or_default()
}

/// Reads `plan --json`: the numbered checklist, each step marked when only a person can do it. The top-level record and
/// verify commands are left out. Anything that is not a plan is None.
#[must_use]
pub fn parse_plan(out: &str) -> Option<PlanView> {
    let v = serde_json::from_str::<Value>(out.trim()).ok().filter(Value::is_object)?;
    let id = text(&v, "id").filter(|i| valid_id(i))?;
    let sections = v
        .get("sections")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|s| {
                    let title = clip(&text(s, "title")?);
                    let items = texts(s, "items").into_iter().map(|t| PlanItem { gate: gate_of(&t), text: t }).collect();
                    Some(PlanSection { gate: gate_of(&title), title, items })
                })
                .collect()
        })
        .unwrap_or_default();
    Some(PlanView {
        title: text(&v, "title").map_or_else(|| id.clone(), |t| clip(&t)),
        target: text(&v, "target").unwrap_or_default(),
        address: text(&v, "address").map(|a| clip(&a)),
        warnings: texts(&v, "warnings"),
        sections,
        id,
    })
}

// ---------------------------------------------------------------- calls

/// The last non-empty line of a failed run, preferring the script's own message.
pub(super) fn failure(out: &RunOut) -> String {
    let pick = |t: &str| t.lines().rev().map(str::trim).find(|l| !l.is_empty()).map(str::to_owned);
    pick(&out.stderr).or_else(|| pick(&out.stdout)).unwrap_or_else(|| "it failed without a message".to_owned()).chars().take(200).collect()
}

/// The call for one verb: no script is `NoEngine`.
pub(super) fn call_for(kun: &Path, verb: &[String], timeout: Duration) -> Result<Call, AccountsError> {
    let script = kun.join(SCRIPT);
    if !script.is_file() {
        return Err(AccountsError::NoEngine);
    }
    let mut args = vec![script.display().to_string()];
    args.extend(verb.iter().cloned());
    Ok(Call { program: Program::Node, args, timeout })
}

fn words(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|p| (*p).to_owned()).collect()
}

/// The ledger's accounts. `probe` false adds `--no-probe`: instant, and `unrecorded` stays empty.
///
/// # Errors
/// No kun, the script's own failure, or output that is not a status.
pub async fn status_with<R: Runner>(runner: &R, kun: &Path, probe: bool) -> Result<StatusView, AccountsError> {
    let mut verb = words(&["status", "--json"]);
    if !probe {
        verb.push("--no-probe".to_owned());
    }
    let out = match runner.run(&call_for(kun, &verb, STATUS_TIMEOUT)?).await {
        Ok(out) if out.code == Some(0) => out,
        Ok(out) => return Err(AccountsError::Run(failure(&out))),
        Err(e) => return Err(AccountsError::Run(e)),
    };
    parse_status(&out.stdout, &recipes_in(kun)).ok_or_else(|| AccountsError::Run("the account script printed no status".to_owned()))
}

/// The plan for one recipe and owner. The caller has checked both.
///
/// # Errors
/// As [`status_with`].
pub async fn plan_with<R: Runner>(runner: &R, kun: &Path, id: &str, target: &str) -> Result<PlanView, AccountsError> {
    let verb = words(&["plan", id, "--for", target, "--json"]);
    let out = match runner.run(&call_for(kun, &verb, PLAN_TIMEOUT)?).await {
        Ok(out) if out.code == Some(0) => out,
        Ok(out) => return Err(AccountsError::Run(failure(&out))),
        Err(e) => return Err(AccountsError::Run(e)),
    };
    parse_plan(&out.stdout).ok_or_else(|| AccountsError::Run("the account script printed no plan".to_owned()))
}
