//! The work files: one JSON per report at `~/.claude/state/reports/work/<repo>-<number>.json`, written by kun's scripts as a
//! fix goes from investigation to the night's batch to shipped. This side only reads them. Unknown fields are ignored and a
//! broken file is skipped.

use std::{
    fs,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Deserializer};
use serde_json::Value;

/// The stages a work file may name.
pub const STAGES: [&str; 6] = ["investigating", "fixing", "tonight", "shipped", "held", "failed"];

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Work {
    #[serde(deserialize_with = "lenient")]
    pub repo: String,
    pub number: u32,
    #[serde(rename = "ref")]
    pub ref_id: Option<String>,
    #[serde(deserialize_with = "lenient")]
    pub title: String,
    #[serde(deserialize_with = "lenient")]
    pub stage: String,
    #[serde(deserialize_with = "lenient")]
    pub why: String,
    pub commit: Option<String>,
    #[serde(deserialize_with = "lenient")]
    pub files: Vec<String>,
    pub test: Option<String>,
    pub diff: Option<String>,
    #[serde(deserialize_with = "stamp")]
    pub started_at: String,
    #[serde(deserialize_with = "stamp")]
    pub updated_at: String,
    /// How many times the fix was tried.
    pub tries: Option<u32>,
    /// The machine (login) working on it; only the service's work carries one.
    pub by: Option<String>,
    pub summary: Option<String>,
    /// The fix's diff as the service holds it, for a machine that has no local file.
    pub diff_text: Option<String>,
}

/// A value that may be `null` is its default.
fn lenient<'de, D: Deserializer<'de>, T: Deserialize<'de> + Default>(d: D) -> Result<T, D::Error> {
    Ok(Option::<T>::deserialize(d)?.unwrap_or_default())
}

/// A time as an ISO string, from a string or from unix seconds or milliseconds.
fn stamp<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(super::wire::stamp_of(&Value::deserialize(d)?))
}

impl Work {
    /// When it last changed, unix seconds (0 when the time does not read).
    #[must_use]
    pub fn at(&self) -> u64 {
        super::config::parse_instant(&self.updated_at).unwrap_or(0)
    }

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
    valid(&w).then_some(w)
}

/// The service's work items (every machine's), those that read.
#[must_use]
pub fn from_service(items: &[Value]) -> Vec<Work> {
    items
        .iter()
        .filter_map(|v| {
            let mut w: Work = serde_json::from_value(v.clone()).ok()?;
            let name = w.repo.rsplit('/').next().unwrap_or_default().to_owned();
            w.repo = name;
            valid(&w).then_some(w)
        })
        .collect()
}

/// One list from the service's work and this machine's files: for a report in both, the one updated last (this machine's file
/// when they tie, because it has the diff on disk).
#[must_use]
pub fn merge(local: Vec<Work>, remote: Vec<Work>) -> Vec<Work> {
    let mut all = local;
    for r in remote {
        match all.iter_mut().find(|o| o.repo == r.repo && o.number == r.number) {
            Some(o) if o.at() >= r.at() => {
                // The local file does not know which machine; the service does.
                if o.by.is_none() {
                    o.by = r.by;
                }
            }
            Some(o) => *o = r,
            None => all.push(r),
        }
    }
    all
}

fn valid(w: &Work) -> bool {
    w.number > 0 && super::config::valid_name(&w.repo) && STAGES.contains(&w.stage.as_str())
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

/// The diff of a fix: the local file when the work file points at one inside `state`, else the text the service holds (cut to 200 KB).
#[must_use]
pub fn diff_of(state: &Path, w: &Work) -> Option<String> {
    w.diff.as_deref().and_then(|p| read_diff(state, p)).or_else(|| {
        let t = w.diff_text.as_deref().filter(|t| !t.is_empty())?;
        let mut end = t.len().min(usize::try_from(DIFF_MAX).unwrap_or(usize::MAX));
        while !t.is_char_boundary(end) {
            end -= 1;
        }
        Some(t[..end].to_owned())
    })
}
