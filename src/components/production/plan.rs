use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

use serde_json::Value;

use super::{
    config::{MAX_PLAN_BYTES, MAX_SPEC_BYTES},
    types::ProductionError,
};
use crate::pack::{
    self,
    station::{STAGE_KEYS, valid_film_id},
};

/// A set key: `[a-z_]{1,32}`.
fn valid_set_key(k: &str) -> bool {
    !k.is_empty() && k.len() <= 32 && k.chars().all(|c| c.is_ascii_lowercase() || c == '_')
}

/// A set value: 1 to 300 characters, no control characters.
fn valid_set_value(v: &str) -> bool {
    let n = v.chars().count();
    (1..=300).contains(&n) && !v.chars().any(char::is_control)
}

/// The arguments of `lock`, after the script path: one stage or `--all`, never both, never neither.
///
/// # Errors
/// On a bad film id, stage, set entry, login, or a spec file together with `--all`.
pub fn lock_args(
    id: &str,
    stage: Option<&str>,
    all: bool,
    set: &BTreeMap<String, String>,
    spec_file: Option<&Path>,
    login: &str,
) -> Result<Vec<String>, ProductionError> {
    let bad = |m: &str| ProductionError::Bad(m.to_owned());
    if !valid_film_id(id) {
        return Err(bad("film id is invalid"));
    }
    if !crate::profile::valid_login(login) {
        return Err(bad("the login is invalid"));
    }
    let mut a = vec!["lock".to_owned(), id.to_owned()];
    match (all, stage) {
        (true, None) => a.push("--all".to_owned()),
        (false, Some(s)) if STAGE_KEYS.contains(&s) => a.push(s.to_owned()),
        (false, Some(s)) => return Err(ProductionError::Bad(format!("unknown stage `{s}`"))),
        _ => return Err(bad("lock one stage or all of them, not both and not neither")),
    }
    for (k, v) in set {
        if !valid_set_key(k) || !valid_set_value(v) {
            return Err(ProductionError::Bad(format!("setting `{k}` is invalid")));
        }
        a.extend(["--set".to_owned(), format!("{k}={v}")]);
    }
    if let Some(f) = spec_file {
        if all {
            return Err(bad("a spec file goes with one stage, not with all"));
        }
        a.extend(["--spec".to_owned(), f.display().to_string()]);
    }
    a.extend(["--by".to_owned(), login.to_owned(), "--no-sync".to_owned(), "--json".to_owned()]);
    Ok(a)
}

/// A spec text: a JSON object of at most 64 KB whose `stage` is the one being locked.
///
/// # Errors
/// When the text is too big, not an object, or names another stage.
pub fn check_spec(text: &str, stage: &str) -> Result<Value, ProductionError> {
    if text.len() > MAX_SPEC_BYTES {
        return Err(ProductionError::Bad("the spec is too big".to_owned()));
    }
    let v: Value = serde_json::from_str(text).map_err(|_| ProductionError::Bad("the spec is not JSON".to_owned()))?;
    if !v.is_object() {
        return Err(ProductionError::Bad("the spec is not a JSON object".to_owned()));
    }
    if v.get("stage").and_then(Value::as_str) != Some(stage) {
        return Err(ProductionError::Bad("the spec names another stage".to_owned()));
    }
    Ok(v)
}

/// A plan text: a JSON object of at most 256 KB.
///
/// # Errors
/// When the text is too big or not an object.
pub fn check_plan(text: &str) -> Result<Value, ProductionError> {
    if text.len() > MAX_PLAN_BYTES {
        return Err(ProductionError::Bad("the plan is too big".to_owned()));
    }
    let v: Value = serde_json::from_str(text).map_err(|_| ProductionError::Bad("the plan is not JSON".to_owned()))?;
    if !v.is_object() {
        return Err(ProductionError::Bad("the plan is not a JSON object".to_owned()));
    }
    Ok(v)
}

/// Where a saved plan goes: `<dir>/<ms>.json`.
#[must_use]
pub fn plan_path(dir: &Path, ms: u128) -> PathBuf {
    dir.join(format!("{ms}.json"))
}

/// Where a spec goes before it is handed to `lock --spec`: `<dir>/<id>-<stage>-<ms>.json`.
#[must_use]
pub fn spec_path(dir: &Path, id: &str, stage: &str, ms: u128) -> PathBuf {
    dir.join(format!("{id}-{stage}-{ms}.json"))
}

pub(super) fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis())
}

/// Writes `text` under `<machine dir>/video/<sub>/`, creating the folder.
pub(super) fn write_video_file(sub: &str, name: impl FnOnce(&Path) -> PathBuf, text: &str) -> Result<PathBuf, ProductionError> {
    let dir = pack::machine_dir().map_err(|e| ProductionError::Run(e.to_string()))?.join("video").join(sub);
    fs::create_dir_all(&dir).map_err(|e| ProductionError::Run(format!("could not create {}: {e}", dir.display())))?;
    let path = name(&dir);
    fs::write(&path, text).map_err(|e| ProductionError::Run(format!("could not write {}: {e}", path.display())))?;
    Ok(path)
}
