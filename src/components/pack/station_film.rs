use std::path::Path;

use serde_json::Value;

use super::{
    config::{BOARD_TIMEOUT, FILL_TIMEOUT, STAGE_KEYS},
    gear::{GEAR, settle},
    paths::kun_dir,
    station_args::{common, valid_formula_id},
    station_parse::json_of,
    station_run::{run_station, run_station_in},
    types::PackError,
};

/// A film id: `hogwarts-intro-introduction-v001`.
#[must_use]
pub fn valid_film_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 96
        && !s.starts_with(['.', '-'])
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        && !s.contains("..")
}

pub(super) fn project_args(project: Option<&str>) -> Result<Vec<String>, PackError> {
    match project.filter(|p| !p.is_empty()) {
        None => Ok(Vec::new()),
        Some(p) if valid_film_id(p) => Ok(vec!["--project".to_owned(), p.to_owned()]),
        Some(_) => Err(PackError::Station("film id is invalid".to_owned())),
    }
}

/// The tab sources this build can draw beyond the ones every kun has, sent as `--sources`: kun offers its opt-in tabs
/// (Queue, Tools, Jobs of the film strip) only to a caller that names them. One list, so the app and kun agree.
pub(super) const VIDEO_SOURCES: &str = "video-queue,video-tools,team-jobs";

/// The arguments of `settings`, after the script path. `--all` asks for every tab with its `when` and the `jobs`
/// list, so a switch of sub or block is answered here with no new process; a kun that does not know the flag
/// prints the tabs of one sub (or an error), and [`settings`] asks again without it.
///
/// # Errors
/// On a bad department, repo or film id.
pub fn settings_args(dept: &str, repo: Option<&str>, project: Option<&str>) -> Result<Vec<String>, PackError> {
    let mut a = vec!["settings".to_owned()];
    a.extend(common(dept, repo, "")?);
    a.extend(project_args(project)?);
    a.push("--all".to_owned());
    a.extend(["--sources".to_owned(), VIDEO_SOURCES.to_owned()]);
    a.push("--json".to_owned());
    Ok(a)
}

/// `settings` as an older kun reads it: no `--all`, no `--sources`.
pub(super) fn settings_args_plain(dept: &str, repo: Option<&str>, project: Option<&str>) -> Result<Vec<String>, PackError> {
    let mut a = settings_args(dept, repo, project)?;
    a.retain(|x| x != "--all" && x != VIDEO_SOURCES);
    a.retain(|x| x != "--sources");
    Ok(a)
}

/// The arguments of `stage`, after the script path.
///
/// # Errors
/// On a bad department, film id or an unknown stage.
pub fn stage_args(dept: &str, project: &str, stage: &str) -> Result<Vec<String>, PackError> {
    if !STAGE_KEYS.contains(&stage) {
        return Err(PackError::Station(format!("unknown stage `{stage}`")));
    }
    if !valid_film_id(project) {
        return Err(PackError::Station("film id is invalid".to_owned()));
    }
    let mut a = vec!["stage".to_owned(), stage.to_owned()];
    a.extend(common(dept, None, "")?);
    a.extend(["--project".to_owned(), project.to_owned(), "--json".to_owned()]);
    Ok(a)
}

/// The arguments of `plan`, after the script path.
///
/// # Errors
/// On a bad formula id, department or repo name.
pub fn plan_args(dept: &str, id: &str, repo: Option<&str>) -> Result<Vec<String>, PackError> {
    if !valid_formula_id(id) {
        return Err(PackError::Station("formula id is invalid".to_owned()));
    }
    let mut a = vec!["plan".to_owned(), id.to_owned()];
    a.extend(common(dept, repo, "")?);
    a.push("--json".to_owned());
    Ok(a)
}

/// A script answer that must be a JSON object; `{"error": "…"}` becomes an `Err`.
pub(super) fn object_of(out: &str) -> Result<Value, PackError> {
    let v = json_of(out)
        .filter(Value::is_object)
        .ok_or_else(|| PackError::Station("the station printed something that is not JSON".to_owned()))?;
    match v.get("error") {
        Some(e) => Err(PackError::Station(e.as_str().map_or_else(|| e.to_string(), str::to_owned))),
        None => Ok(v),
    }
}

/// The department's settings menu as the live script answers it (kun's checkout, Node): the first ask with `--all`, and once more the
/// old way for a kun that rejects the flag.
pub(super) async fn live_in(kun: &Path, home: &Path, args: Vec<String>, plain: Vec<String>) -> Result<Value, PackError> {
    let first = run_station_in(kun, home, args, BOARD_TIMEOUT).await.map_err(PackError::Station).and_then(|out| object_of(&out));
    match first {
        // "no settings" is the department's answer, not the flag's: asking again would say it twice.
        Err(PackError::Station(m)) if m.contains("no settings") => Err(PackError::Station(m)),
        // A kun that rejects `--all` answers an error: ask once more the old way.
        Err(_) => object_of(&run_station_in(kun, home, plain, BOARD_TIMEOUT).await.map_err(PackError::Station)?),
        ok => ok,
    }
}

/// [`settings`] for a given kun checkout, home folder and bundled copy (`gear.fixture.json`'s text).
///
/// # Errors
/// As [`settings`].
pub(super) async fn settings_in(kun: &Path, home: &Path, dept: &str, repo: Option<&str>, project: Option<&str>, bundle: &str) -> Result<Value, PackError> {
    let (args, plain) = (settings_args(dept, repo, project)?, settings_args_plain(dept, repo, project)?);
    settle(live_in(kun, home, args, plain).await, dept, project, bundle)
}

/// The department's Video settings menu as the script reads it, passed through. When the live script cannot answer (no Node, an old Node,
/// no or an old kun folder) and no film was asked, the bundled copy answers with `"bundled": true` and `"why"`: a live answer always wins.
///
/// # Errors
/// A message when the arguments are bad, the department has no settings, a film was asked and the script cannot answer, or there is no
/// live answer and no bundled copy.
pub async fn settings(dept: &str, repo: Option<&str>, project: Option<&str>) -> Result<Value, PackError> {
    // kun knows nothing of a department that a repo brings: its menu is in the repo.
    if let Some(own) = super::guest::gear(dept, repo) {
        return own;
    }
    match (kun_dir(), dirs::home_dir()) {
        (Ok(kun), Some(home)) => settings_in(&kun, &home, dept, repo, project, GEAR).await,
        (kun, home) => {
            settings_args(dept, repo, project)?;
            settle(Err(kun.err().unwrap_or_else(|| home.map_or(PackError::NoHome, |_| PackError::NoHome))), dept, project, GEAR)
        }
    }
}

/// One production stage of a film, passed through.
///
/// # Errors
/// As [`settings`].
pub async fn stage(dept: &str, project: &str, stage: &str) -> Result<Value, PackError> {
    let args = stage_args(dept, project, stage)?;
    object_of(&run_station(args, BOARD_TIMEOUT).await.map_err(PackError::Station)?)
}

/// The plan of one formula, passed through. An older kun has no `plan` verb and answers an error.
///
/// # Errors
/// As [`settings`].
pub async fn plan(dept: &str, id: &str, repo: Option<&str>) -> Result<Value, PackError> {
    let args = plan_args(dept, id, repo)?;
    object_of(&run_station(args, FILL_TIMEOUT).await.map_err(PackError::Station)?)
}
