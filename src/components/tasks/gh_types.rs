use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::page_types::PageLabel;

/// One person on an issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Person {
    pub login: String,
    pub avatar: String,
}

/// One open issue, shaped for the banner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub repo: String,
    pub number: u32,
    pub title: String,
    pub url: String,
    pub labels: Vec<String>,
    /// The same labels with their GitHub colours (empty in a snapshot older than the field).
    #[serde(default)]
    pub label_colors: Vec<PageLabel>,
    pub assignees: Vec<Person>,
    pub updated_at: String,
    pub body: String,
    /// Who opened it (none when GitHub's account is gone or not a valid login).
    pub author: Option<Person>,
    pub created_at: String,
    /// GitHub's `authorAssociation`: OWNER, MEMBER, CONTRIBUTOR, NONE …
    pub author_association: String,
}

/// What `issues` answers: the list, and why it is empty when `gh` could not say.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct IssuesView {
    pub issues: Vec<Issue>,
    pub reason: Option<String>,
}

#[derive(Debug, thiserror::Error)]
pub enum IssueError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("{0}")]
    Gh(String),
}

impl Serialize for IssueError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

#[derive(Deserialize)]
pub(super) struct RawRepo {
    pub(super) name: Option<String>,
    #[serde(rename = "nameWithOwner")]
    pub(super) name_with_owner: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct RawLabel {
    pub(super) name: String,
    #[serde(default)]
    pub(super) color: String,
}

#[derive(Deserialize)]
pub(super) struct RawPerson {
    pub(super) login: String,
}

#[derive(Deserialize)]
pub(super) struct Assigned {
    pub(super) assignees: Vec<RawPerson>,
}

#[derive(Deserialize)]
pub(super) struct RawIssue {
    pub(super) number: u32,
    #[serde(default)]
    pub(super) title: String,
    #[serde(default)]
    pub(super) url: String,
    pub(super) repository: Option<RawRepo>,
    #[serde(default)]
    pub(super) labels: Vec<RawLabel>,
    #[serde(default)]
    pub(super) assignees: Vec<RawPerson>,
    #[serde(default, rename = "updatedAt")]
    pub(super) updated_at: String,
    #[serde(default)]
    pub(super) body: Option<String>,
    #[serde(default)]
    pub(super) author: Option<RawPerson>,
    #[serde(default, rename = "createdAt")]
    pub(super) created_at: String,
    #[serde(default, rename = "authorAssociation")]
    pub(super) author_association: String,
}

/// One hit of [`find_issue_by_text`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "tasks/types.ts")]
pub struct Found {
    pub url: String,
    pub title: String,
}
