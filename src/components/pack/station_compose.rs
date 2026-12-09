//! The `compose` verb of the station: its arguments and the call. Split from station.rs to keep that file under its ceiling.
use std::collections::BTreeMap;

use serde_json::Value;

use super::{
    config::FILL_TIMEOUT,
    paths::valid_name,
    station_args::{common, set_args},
    station_film::{object_of, project_args},
    station_run::run_station,
    types::PackError,
};

/// The arguments of `compose`, after the script path. The `set` keys are choice keys (`ratio`), and
/// their values may hold spaces, `:` and `+` (`9:16`, `burned in`): the slot rule already allows them.
///
/// # Errors
/// On a bad department, repo, film id or `set` entry.
pub fn compose_args(
    dept: &str,
    repo: Option<&str>,
    project: Option<&str>,
    sub: Option<&str>,
    set: &BTreeMap<String, String>,
) -> Result<Vec<String>, PackError> {
    let mut a = vec!["compose".to_owned()];
    a.extend(common(dept, repo, "")?);
    a.extend(project_args(project)?);
    // The sub on screen decides which tabs count; "" is All of the department.
    if let Some(sub) = sub.filter(|x| !x.is_empty()) {
        a.extend(["--sub".to_owned(), if valid_name(sub) { sub.to_owned() } else { return Err(PackError::BadName) }]);
    }
    a.extend(set_args(set)?);
    a.push("--json".to_owned());
    Ok(a)
}

/// A request composed from choices (no model), passed through.
///
/// # Errors
/// As [`settings`].
pub async fn compose(
    dept: &str,
    repo: Option<&str>,
    project: Option<&str>,
    sub: Option<&str>,
    set: &BTreeMap<String, String>,
) -> Result<Value, PackError> {
    let args = compose_args(dept, repo, project, sub, set)?;
    object_of(&run_station(args, FILL_TIMEOUT).await.map_err(PackError::Station)?)
}
