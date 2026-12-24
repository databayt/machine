//! Departments a repository brings with it. The eight are the company's and live in kun; a repo listed in [`TABLE`] adds one
//! of its own, shown only while that repo is chosen. Its files are read from the person's own clone on every call and never
//! copied: the repo may be private, and this app and kun are public.

use std::{fs, path::{Path, PathBuf}};

use super::{link, types::PackError};

/// The repo, and the one department of its `departments/` folder that the app shows.
const TABLE: [(&str, &str); 1] = [("sajiyah", "studio")];

/// The department `repo` brings, if it brings one.
#[must_use]
pub fn department_of_repo(repo: &str) -> Option<&'static str> {
    TABLE.iter().find(|(r, _)| *r == repo).map(|(_, d)| *d)
}

/// The repo that brings `dept`; `None` for the company's own departments.
#[must_use]
pub fn repo_of_department(dept: &str) -> Option<&'static str> {
    TABLE.iter().find(|(_, d)| *d == dept).map(|(r, _)| *r)
}

/// Every repo that brings a department.
pub fn repos() -> impl Iterator<Item = &'static str> {
    TABLE.iter().map(|(r, _)| *r)
}

/// The first of `roots` with a clone of `repo` that holds the department's prompt. Pure over the disk it is given.
#[must_use]
pub fn clone_under(roots: &[PathBuf], repo: &str) -> Option<PathBuf> {
    let dept = department_of_repo(repo)?;
    roots.iter().map(|r| r.join(repo)).find(|d| d.join("departments").join(dept).join("prompt.md").is_file())
}

/// This computer's clone of `repo`: under the repos root, else in the home folder (as code mode looks).
#[must_use]
pub fn clone_of(repo: &str) -> Option<PathBuf> {
    department_of_repo(repo)?;
    let roots: Vec<PathBuf> = crate::repos::repos_root().ok().into_iter().chain(dirs::home_dir()).collect();
    clone_under(&roots, repo)
}

/// The folder whose `departments/<dept>` holds a department's files: the repo's clone for one a repo brings, else kun.
#[must_use]
pub fn source_of(kun: &Path, dept: &str) -> PathBuf {
    repo_of_department(dept).and_then(clone_of).unwrap_or_else(|| kun.to_path_buf())
}

/// The settings menu a repo gives its own department (`departments/<dept>/gear.json`, the shape the station answers in).
/// `None` for the company's departments; `no settings` (the words the gear reads as
/// "nothing to show") when another repo is chosen, or the clone or the file is not here.
#[must_use]
pub fn gear(dept: &str, chosen: Option<&str>) -> Option<Result<serde_json::Value, PackError>> {
    let repo = repo_of_department(dept)?;
    let mine = chosen.is_none_or(|c| c == repo);
    Some(clone_of(repo).filter(|_| mine).and_then(|c| gear_in(&c, dept)).ok_or_else(|| PackError::Station("no settings".to_owned())))
}

/// [`gear`] in a given clone.
#[must_use]
pub fn gear_in(clone: &Path, dept: &str) -> Option<serde_json::Value> {
    let text = fs::read_to_string(clone.join("departments").join(dept).join("gear.json")).ok()?;
    serde_json::from_str::<serde_json::Value>(&text).ok().filter(super::gear::has_tabs)
}

/// What a run in a repo's department reads first, as paths inside the repo. `None` for the company's departments.
#[must_use]
pub fn read_first(dept: &str, sub: Option<&str>) -> Option<String> {
    let repo = repo_of_department(dept)?;
    let part = sub.filter(|s| super::valid_name(s)).map(|s| format!(", `departments/{dept}/{s}/unit.json`")).unwrap_or_default();
    Some(format!("Before you start, read in the {repo} repository: `AGENTS.md`, `departments/{dept}/prompt.md`{part}."))
}

/// The names in `dir` that `keep` accepts, sorted.
fn names_in(dir: &Path, keep: impl Fn(&Path) -> Option<String>) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e| keep(&e.path())).filter(|n| super::valid_name(n)).collect();
    names.sort();
    names
}

/// Links the skills and agents of the clone `repo` into the working folder `dir` when `wanted`, else removes the links an
/// earlier run left. The skills come from `.agents/skills`: `.claude/skills` is a symlink there, which git on Windows may
/// write as a text file.
///
/// # Errors
/// On a filesystem failure.
pub fn link_tools_from(repo: &Path, dir: &Path, wanted: bool) -> Result<(), PackError> {
    let (skills, agents) = (repo.join(".agents/skills"), repo.join(".claude/agents"));
    let (to_skills, to_agents) = (dir.join(".claude/skills"), dir.join(".claude/agents"));
    if !wanted {
        link::unlink_from(&skills, &to_skills)?;
        return link::unlink_from(&agents, &to_agents);
    }
    let name = |p: &Path| p.file_name().map(|n| n.to_string_lossy().into_owned());
    let found = names_in(&skills, |p| p.join("SKILL.md").is_file().then(|| name(p)).flatten());
    link::place_skills(&skills, &to_skills, &found)?;
    let found = names_in(&agents, |p| name(p)?.strip_suffix(".md").map(str::to_owned));
    link::link_agents(&agents, &to_agents, &found)
}

/// [`link_tools_from`] for every repo that brings a department: linked for the `chosen` one, unlinked for the others.
///
/// # Errors
/// On a filesystem failure.
pub fn link_tools(dir: &Path, chosen: Option<&str>) -> Result<(), PackError> {
    repos().filter_map(|r| Some((r, clone_of(r)?))).try_for_each(|(r, clone)| link_tools_from(&clone, dir, chosen == Some(r)))
}

#[cfg(test)]
#[path = "guest_test.rs"]
mod tests;
