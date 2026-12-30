//! The tasks of a meeting's note on their way to issues.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::ending::Owner;

/// One task of the list, with where Claude would file it. The person may change every word before anything is sent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "meeting/types.ts")]
pub(super) struct AgreedTask {
    /// The line of the note it comes from, as it stands there.
    pub line: String,
    /// The issue's title, and all it says of the meeting.
    pub title: String,
    pub repo: String,
    pub sub: String,
    /// `feature`, `bug`, `chore`, `docs`, `refactor` or `ops`.
    pub kind: String,
    /// `P0` to `P3`.
    pub priority: String,
    /// A login of `departments/team.json`.
    pub owner: String,
    /// Claude wrote the title for the public. False: it is the note's own words, and the person must read it first.
    pub cleaned: bool,
}

/// A sub-department an issue can go to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "meeting/types.ts")]
pub(super) struct SubChoice {
    pub name: String,
    /// `sales.outreach`: the name a sprint goes by.
    pub path: String,
    pub title: String,
    pub title_ar: String,
}

/// The list the person approves.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "meeting/types.ts")]
pub(super) struct AgreedPlan {
    pub tasks: Vec<AgreedTask>,
    pub repos: Vec<String>,
    pub subs: Vec<SubChoice>,
    #[ts(type = "Array<{ login: string, name: string }>")]
    pub owners: Vec<Owner>,
    /// This computer keeps the sprint file, so the tasks can join the running sprint from here.
    pub can_join: bool,
}

/// A filed task that joins its sub-department's sprint.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, TS)]
#[ts(export, export_to = "meeting/types.ts")]
pub(super) struct JoinTask {
    pub task: AgreedTask,
    pub url: String,
}

/// What the sprint took.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "meeting/types.ts")]
pub(super) struct Joined {
    pub added: u32,
    /// Why each of the others stayed out.
    pub skipped: Vec<String>,
}
