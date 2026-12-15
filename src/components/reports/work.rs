//! The work files: one JSON per report at `~/.claude/state/reports/work/<repo>-<number>.json`, written by kun's scripts as a
//! fix goes from investigation to the night's batch to shipped. This side only reads them. Unknown fields are ignored and a
//! broken file is skipped.

use std::{
    fs,
    path::{Path, PathBuf},
};

use serde::Deserialize;

/// The stages a work file may name.
pub const STAGES: [&str; 6] = ["investigating", "fixing", "tonight", "shipped", "held", "failed"];

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Work {
    pub repo: String,
    pub number: u32,
    #[serde(rename = "ref")]
    pub ref_id: Option<String>,
    pub title: String,
    pub stage: String,
    pub why: String,
    pub commit: Option<String>,
    pub files: Vec<String>,
    pub test: Option<String>,
    pub diff: Option<String>,
    pub started_at: String,
    pub updated_at: String,
}

impl Work {
    /// The stage a row shows: a failed fix is held for a person.
    #[must_use]
    pub fn row_stage(&self) -> &str {
        if self.stage == "failed" { "held" } else { &self.stage }
    }

    /// A person must look: held, or a fix that failed.
    #[must_use]
    pub fn needs_person(&self) -> bool {
        matches!(self.stage.as_str(), "held" | "failed")
    }

    /// Past the point where an undo is safe: the night's batch has it, or it shipped.
    #[must_use]
    pub fn locked(&self) -> bool {
        matches!(self.stage.as_str(), "tonight" | "shipped")
    }
}

#[must_use]
pub fn dir_in(state: &Path) -> PathBuf {
    state.join("work")
}

/// The work file's text as a [`Work`], or `None` when it is broken or names a stage or repo we do not know.
#[must_use]
pub fn parse(text: &str) -> Option<Work> {
    let w: Work = serde_json::from_str(text).ok()?;
    (w.number > 0 && super::config::valid_name(&w.repo) && STAGES.contains(&w.stage.as_str())).then_some(w)
}

/// Every readable work file; where one report has several, the most recently updated.
#[must_use]
pub fn read_all(state: &Path) -> Vec<Work> {
    let Ok(rd) = fs::read_dir(dir_in(state)) else { return Vec::new() };
    let mut all: Vec<Work> = Vec::new();
    for e in rd.filter_map(Result::ok) {
        if e.path().extension().is_none_or(|x| x != "json") {
            continue;
        }
        let Some(w) = fs::read_to_string(e.path()).ok().and_then(|t| parse(&t)) else { continue };
        match all.iter_mut().find(|o| o.repo == w.repo && o.number == w.number) {
            Some(o) if o.updated_at >= w.updated_at => {}
            Some(o) => *o = w,
            None => all.push(w),
        }
    }
    all
}

#[must_use]
pub fn find<'a>(work: &'a [Work], repo: &str, number: u32) -> Option<&'a Work> {
    work.iter().find(|w| w.repo == repo && w.number == number)
}

const DIFF_MAX: u64 = 200 * 1024;

/// The diff the work file points at, only when the path is inside `state` (links and `..` resolved first); at most 200 KB.
#[must_use]
pub fn read_diff(state: &Path, diff: &str) -> Option<String> {
    use std::io::Read;
    let root = state.canonicalize().ok()?;
    let path = Path::new(diff).canonicalize().ok()?;
    if !path.starts_with(&root) || !path.is_file() {
        return None;
    }
    let mut buf = Vec::new();
    fs::File::open(path).ok()?.take(DIFF_MAX).read_to_end(&mut buf).ok()?;
    Some(String::from_utf8_lossy(&buf).into_owned())
}
