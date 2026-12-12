//! What crosses the page boundary for the local store. The TypeScript is generated into `types.ts`.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// One remembered fact, as the index holds it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "memory/types.ts", rename_all = "camelCase")]
pub struct MemoryRow {
    #[ts(type = "number")]
    pub id: i64,
    /// `me`, `team` or `org`.
    pub scope: String,
    pub dept: Option<String>,
    pub kind: String,
    pub title: String,
    pub slug: String,
    pub body: String,
    pub why: Option<String>,
    pub how: Option<String>,
    /// The markdown file this row was read from.
    pub source: Option<String>,
    pub importance: u8,
    pub pinned: bool,
    pub uses: u32,
    #[ts(type = "number | null")]
    pub last_used: Option<i64>,
    #[ts(type = "number")]
    pub valid_from: i64,
    /// Set when a newer fact replaced this one; such a row is never recalled.
    #[ts(type = "number | null")]
    pub valid_to: Option<i64>,
    #[ts(type = "number | null")]
    pub superseded_by: Option<i64>,
    pub hash: String,
}

/// A recalled fact and the score that ranked it.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "memory/types.ts", rename_all = "camelCase")]
pub struct Recalled {
    pub row: MemoryRow,
    pub score: f64,
}

/// A fact someone wants remembered: for the whole team (scope `team`, the default) or on this computer only (scope `me`).
#[derive(Debug, Clone, Default, Deserialize, TS)]
#[serde(rename_all = "camelCase", default)]
#[ts(export, export_to = "memory/types.ts", rename_all = "camelCase")]
pub struct Candidate {
    pub title: String,
    pub slug: String,
    /// `user`, `feedback`, `project` or `reference`.
    pub kind: String,
    pub body: String,
    pub why: Option<String>,
    pub how: Option<String>,
    pub dept: Option<String>,
    /// 1 to 5; 3 when missing.
    pub importance: Option<u8>,
    /// True when this fact replaces the one it matches instead of adding to it.
    pub supersede: bool,
    /// `team` (shared with every teammate through the notes sync; the default when this computer has a team folder) or
    /// `me` (this computer only). A team fact's `dept` only filters recall: every teammate can read every team fact.
    pub scope: Option<String>,
}

/// What a write did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "decision", rename_all = "camelCase")]
#[ts(export, export_to = "memory/types.ts", rename_all = "camelCase")]
pub enum Decision {
    /// A new file and row.
    Add {
        #[ts(type = "number")]
        id: i64,
    },
    /// An `## Update` section was appended to the matching fact.
    Update {
        #[ts(type = "number")]
        id: i64,
    },
    /// The matching fact is closed (`validTo`) and a new one stands in its place.
    Supersede {
        #[ts(type = "number")]
        id: i64,
        #[ts(type = "number")]
        old: i64,
    },
    /// The same fact was already there.
    Noop {
        #[ts(type = "number")]
        id: i64,
    },
}

/// A row before it has an id (not sent to the page).
#[derive(Debug, Clone, Default)]
pub struct NewRow {
    pub scope: String,
    pub dept: Option<String>,
    pub kind: String,
    pub title: String,
    pub slug: String,
    pub body: String,
    pub why: Option<String>,
    pub how: Option<String>,
    pub source: Option<String>,
    pub importance: u8,
    pub pinned: bool,
    pub uses: u32,
    pub last_used: Option<i64>,
    pub valid_from: i64,
    pub valid_to: Option<i64>,
    /// The slug of the fact that replaced this one, as the file says it; resolved to an id by `reindex`.
    pub superseded_slug: Option<String>,
    pub hash: String,
}

