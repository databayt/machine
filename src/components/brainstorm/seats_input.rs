//! brainstorm — the compiled seat text a `<seat>-config` task is handed: instructions, marker and the per-repo
//! projects kun writes under `~/.kun/seats/<seat>/`. A submodule of `seats.rs`, which re-exports it.

use std::path::Path;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{MAX_INDEX_BYTES, MAX_INSTRUCTIONS_BYTES, MAX_PROJECT_BYTES, MAX_PROJECTS};

/// One per-repo project a config task creates in the seat: `databayt · <repo>` and its instructions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct ProjectInput {
    pub name: String,
    pub text: String,
}

/// One line of `projects/index.json`, as kun compiles it (its `marker` is not needed here).
#[derive(Deserialize)]
struct IndexEntry {
    name: String,
    file: String,
}

/// What a config task is given to apply: the compiled instructions and their marker, and the seat's projects.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct ConfigInput {
    pub text: String,
    pub marker: String,
    pub projects: Vec<ProjectInput>,
}

/// A project file name kun writes: a plain `<repo>.md`, never a path.
fn plain_project_file(file: &str) -> bool {
    let stem = file.strip_suffix(".md").unwrap_or("");
    !stem.is_empty()
        && stem.len() <= 100
        && !stem.starts_with(['.', '-'])
        && stem
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '_' | '-'))
}

/// Reads `<home>/seats/<seat>/instructions.txt` and `marker`, then the projects `projects/index.json` lists
/// (each `projects/<repo>.md`, at most 8 KB), and nothing else. The seat must be a plain seat id that kun
/// lists (`known`); a link in place of a file, a missing file, an instructions file over 16 KB or a project
/// that is missing, linked, empty or over 8 KB is refused. A seat with no `projects/index.json` has no projects.
///
/// # Errors
/// A message for the person: an unknown seat, or text that is missing, too large or not a plain file.
pub fn read_config_input(home: &Path, seat: &str, known: &[String]) -> Result<ConfigInput, String> {
    if !super::super::valid_seat_id(seat) || !known.iter().any(|k| k == seat) {
        return Err(format!("unknown seat `{seat}`"));
    }
    let dir = home.join("seats").join(seat);
    let missing = || format!("no compiled text for {seat}: run kun compile --only seats");
    let plain = |path: &Path, max: u64| -> Result<String, String> {
        let meta = std::fs::symlink_metadata(path).map_err(|_| missing())?;
        if !meta.is_file() {
            return Err(missing());
        }
        if meta.len() > max {
            return Err(format!(
                "{} is larger than {max} bytes",
                path.file_name()
                    .map_or_else(String::new, |n| n.to_string_lossy().into_owned())
            ));
        }
        std::fs::read_to_string(path).map_err(|_| missing())
    };
    let text = plain(&dir.join("instructions.txt"), MAX_INSTRUCTIONS_BYTES)?;
    let marker = plain(&dir.join("marker"), 1024)?.trim().to_owned();
    if text.trim().is_empty() || marker.is_empty() {
        return Err(missing());
    }
    let projects = read_projects(&dir, &plain)?;
    Ok(ConfigInput {
        text,
        marker,
        projects,
    })
}

fn read_projects(
    dir: &Path,
    plain: &dyn Fn(&Path, u64) -> Result<String, String>,
) -> Result<Vec<ProjectInput>, String> {
    let pdir = dir.join("projects");
    if std::fs::symlink_metadata(&pdir).is_err() {
        return Ok(Vec::new());
    }
    if !std::fs::symlink_metadata(&pdir).is_ok_and(|m| m.is_dir()) {
        return Err("projects is not a plain folder".to_owned());
    }
    let index: Vec<IndexEntry> =
        serde_json::from_str(&plain(&pdir.join("index.json"), MAX_INDEX_BYTES)?)
            .map_err(|_| "projects/index.json is not a list of projects".to_owned())?;
    if index.len() > MAX_PROJECTS {
        return Err(format!("more than {MAX_PROJECTS} projects"));
    }
    index
        .into_iter()
        .map(|e| {
            let name = e.name.trim().to_owned();
            if name.is_empty()
                || name.chars().count() > 120
                || name.chars().any(char::is_control)
                || !plain_project_file(&e.file)
            {
                return Err(format!("project `{}` is not a plain name and file", e.file));
            }
            let text = plain(&pdir.join(&e.file), MAX_PROJECT_BYTES)?;
            if text.trim().is_empty() {
                return Err(format!("project {} is empty", e.file));
            }
            Ok(ProjectInput { name, text })
        })
        .collect()
}
