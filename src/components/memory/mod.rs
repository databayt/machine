//! memory — proposals to the company brain (`<kun>/.claude/memory`), through kun.
//!
//! The chat may end a reply with a `kun-remember` block; the person decides to propose it. A
//! proposal goes to kun (`POST /api/machine/brain/proposals`), the people who may decide see it
//! in `list`, and `decide` accepts or rejects it. The brain is public, so this side re-checks
//! every field before anything leaves the computer; kun checks again.
//!
//! Beside that, the computer has its own memory: markdown files (the source of truth) under `~/.kun/memory/me` (and the
//! team's, shared through the notes sync, in the notes folder's `memory/`), a
//! rebuildable `SQLite` index with `FTS5` (`store`), Arabic-aware matching (`normalize`), scored recall (`recall`), writes
//! that reconcile against what is there (`write`), the block a new chat starts with (`inject`) and a nightly tidy
//! (`sleep`, run by `sleep_run`).

pub mod files;
pub mod inject;
pub mod mcp;
mod mcp_edit;
pub mod mcp_path;
mod mcp_team;
mod mcp_tools;
mod rows;
pub mod mcp_serve;
pub mod normalize;
pub mod recall;
pub mod sleep;
pub mod sleep_run;
pub mod sources;
pub mod store;
pub mod types;
pub mod write;

mod actions;

pub use mcp_serve::run_stdio;

use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use ts_rs::TS;

use crate::network::api::{Api, ApiError, get_json, post_json};

/// The longest title, in characters.
pub const MAX_TITLE: usize = 120;
/// The longest slug, in characters.
pub const MAX_SLUG: usize = 64;
/// The longest body, in characters.
pub const MAX_BODY: usize = 8192;
/// The longest reason a decision may carry, in characters.
pub const MAX_REASON: usize = 500;
/// What a fact may be.
pub const KINDS: [&str; 4] = ["user", "feedback", "project", "reference"];

#[derive(Debug, thiserror::Error)]
pub enum MemoryError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("{0}")]
    Api(String),
    /// The local index or a memory file failed.
    #[error("{0}")]
    Store(String),
}

impl Serialize for MemoryError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// What an `ApiError` says to a person.
#[must_use]
pub fn api_message(e: &ApiError) -> String {
    match e {
        ApiError::Status { status: 403, .. } => "your account may not decide this proposal".to_owned(),
        ApiError::Status { status: 404, .. } => "that proposal is not there any more".to_owned(),
        ApiError::Status { status: 409, .. } => "someone already decided this proposal".to_owned(),
        ApiError::Status { status: 429, .. } => "too many requests, try again in a minute".to_owned(),
        other => other.to_string(),
    }
}

impl From<ApiError> for MemoryError {
    fn from(e: ApiError) -> Self {
        Self::Api(api_message(&e))
    }
}

/// One proposed fact, as kun lists it (`src/lib/contract.ts`, `BrainProposal`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "memory/types.ts")]
pub struct BrainProposal {
    pub id: String,
    pub author: String,
    #[serde(default)]
    pub department: Option<String>,
    pub slug: String,
    pub title: String,
    /// `user`, `feedback`, `project` or `reference`.
    #[serde(rename = "type")]
    #[ts(rename = "type")]
    pub kind: String,
    pub body: String,
    /// `pending`, `accepted`, `rejected` or `applied`.
    pub status: String,
    #[serde(default)]
    pub decided_by: Option<String>,
    #[serde(default)]
    pub decided_at: Option<String>,
    #[serde(default)]
    pub reason: Option<String>,
    #[serde(default)]
    pub applied_sha: Option<String>,
    pub created_at: String,
    /// Whether the caller may accept or reject it.
    #[serde(default)]
    pub can_decide: bool,
}

#[derive(Debug, Deserialize)]
struct One {
    proposal: BrainProposal,
}

#[derive(Debug, Deserialize)]
struct Many {
    proposals: Vec<BrainProposal>,
}

/// A slug is kebab-case: `^[a-z0-9]+(-[a-z0-9]+)*$`, at most [`MAX_SLUG`] characters.
#[must_use]
pub fn valid_slug(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= MAX_SLUG
        && s.split('-')
            .all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

/// A proposal id as kun makes them: letters, digits, `-` and `_`, at most 64.
fn valid_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// The body of `POST /api/machine/brain/proposals`, checked.
///
/// # Errors
/// When the title, slug, type or body breaks its rule.
pub fn proposal_body(
    title: &str,
    slug: &str,
    kind: &str,
    body: &str,
    department: Option<&str>,
) -> Result<serde_json::Value, MemoryError> {
    let title = title.trim();
    let body = body.trim();
    if title.is_empty() || title.chars().count() > MAX_TITLE {
        return Err(MemoryError::Invalid("the title must be 1 to 120 characters"));
    }
    if !valid_slug(slug) {
        return Err(MemoryError::Invalid("the slug must be kebab-case, at most 64 characters"));
    }
    if !KINDS.contains(&kind) {
        return Err(MemoryError::Invalid("the type must be user, feedback, project or reference"));
    }
    if body.is_empty() || body.chars().count() > MAX_BODY {
        return Err(MemoryError::Invalid("the fact must be 1 to 8192 characters"));
    }
    let mut v = json!({ "title": title, "slug": slug, "type": kind, "body": body });
    if let Some(d) = department.map(str::trim).filter(|d| !d.is_empty()) {
        if !crate::pack::valid_name(d) {
            return Err(MemoryError::Invalid("that department name is not valid"));
        }
        v["department"] = json!(d);
    }
    Ok(v)
}

/// The body of `POST /api/machine/brain/decide`, checked.
///
/// # Errors
/// When the id, the decision or the reason breaks its rule.
pub fn decision_body(id: &str, decision: &str, reason: Option<&str>) -> Result<serde_json::Value, MemoryError> {
    if !valid_id(id) {
        return Err(MemoryError::Invalid("that proposal id is not valid"));
    }
    if decision != "accept" && decision != "reject" {
        return Err(MemoryError::Invalid("the decision must be accept or reject"));
    }
    let mut v = json!({ "id": id, "decision": decision });
    if let Some(r) = reason.map(str::trim).filter(|r| !r.is_empty()) {
        if r.chars().count() > MAX_REASON {
            return Err(MemoryError::Invalid("the reason is at most 500 characters"));
        }
        v["reason"] = json!(r);
    }
    Ok(v)
}

/// Proposes a fact.
///
/// # Errors
/// On a bad field, or from kun.
pub async fn propose_with(
    api: &impl Api,
    title: &str,
    slug: &str,
    kind: &str,
    body: &str,
    department: Option<&str>,
) -> Result<BrainProposal, MemoryError> {
    let body = proposal_body(title, slug, kind, body, department)?;
    let one: One = post_json(api, "/api/machine/brain/proposals", &body).await?;
    Ok(one.proposal)
}

/// The caller's own proposals and the ones they may decide, newest first.
///
/// # Errors
/// From kun.
pub async fn list_with(api: &impl Api) -> Result<Vec<BrainProposal>, MemoryError> {
    let mut many: Many = get_json(api, "/api/machine/brain/proposals").await?;
    many.proposals.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(many.proposals)
}

/// Accepts or rejects a proposal.
///
/// # Errors
/// On a bad field, or from kun (403 when the caller may not decide).
pub async fn decide_with(
    api: &impl Api,
    id: &str,
    decision: &str,
    reason: Option<&str>,
) -> Result<BrainProposal, MemoryError> {
    let body = decision_body(id, decision, reason)?;
    let one: One = post_json(api, "/api/machine/brain/decide", &body).await?;
    Ok(one.proposal)
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("memory")
        .invoke_handler(actions::handler())
        .setup(|_app, _api| {
            // A day apart, on AC power, when the computer is idle; the first look is a while after launch.
            tauri::async_runtime::spawn(sleep_run::supervise());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "fixture_test.rs"]
mod fixture;

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "team_test.rs"]
mod team_tests;
