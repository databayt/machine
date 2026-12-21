use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Who did something on an issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "tasks/types.ts")]
pub(super) struct PageActor {
    pub(super) login: String,
    pub(super) avatar: String,
}

/// A label with its GitHub colour.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "tasks/types.ts")]
pub struct PageLabel {
    pub name: String,
    /// `#rrggbb`.
    pub color: String,
    /// The text on it is dark (the colour is a light one).
    pub light: bool,
}

/// Another issue or pull request.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "tasks/types.ts")]
pub(super) struct PageRef {
    pub(super) repo: String,
    pub(super) number: u32,
    pub(super) title: String,
    pub(super) url: String,
    /// `OPEN`, `CLOSED` or `MERGED`.
    pub(super) state: String,
}

/// A commit that names the issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "tasks/types.ts")]
pub(super) struct PageCommit {
    pub(super) sha: String,
    pub(super) message: String,
    pub(super) url: String,
}

/// One thing on the issue's timeline. Neighbours of one kind by one person are one item, as on GitHub.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export, export_to = "tasks/types.ts")]
pub(super) enum PageItem {
    /// `html` is GitHub's own rendering, cleaned.
    Comment { actor: PageActor, at: String, association: String, html: String },
    Labels { actor: PageActor, at: String, added: Vec<PageLabel>, removed: Vec<PageLabel> },
    Assigned { actor: PageActor, at: String, added: Vec<String>, removed: Vec<String> },
    Commits { actor: PageActor, at: String, commits: Vec<PageCommit> },
    Closed { actor: PageActor, at: String, reason: String },
    Reopened { actor: PageActor, at: String },
    Renamed { actor: PageActor, at: String, from: String, to: String },
    Mentioned { actor: PageActor, at: String, source: PageRef },
}

/// An issue as GitHub's page shows it, ready to draw.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "tasks/types.ts")]
pub(super) struct IssuePage {
    pub(super) repo: String,
    pub(super) number: u32,
    pub(super) title: String,
    pub(super) url: String,
    pub(super) open: bool,
    /// Why it is closed: `COMPLETED`, `NOT_PLANNED`, `DUPLICATE`; empty while open.
    pub(super) reason: String,
    pub(super) author: PageActor,
    pub(super) at: String,
    pub(super) association: String,
    /// GitHub's own rendering of the body, cleaned.
    pub(super) html: String,
    pub(super) labels: Vec<PageLabel>,
    pub(super) assignees: Vec<PageActor>,
    pub(super) participants: Vec<PageActor>,
    /// The issue type, when the org set one.
    pub(super) category: Option<String>,
    pub(super) milestone: Option<String>,
    pub(super) parent: Option<PageRef>,
    pub(super) children: Vec<PageRef>,
    /// Pull requests that close it.
    pub(super) pulls: Vec<PageRef>,
    pub(super) items: Vec<PageItem>,
    /// Older timeline entries that were not read.
    pub(super) earlier: u32,
}
