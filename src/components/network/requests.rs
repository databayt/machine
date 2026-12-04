//! Requests to Abdout (kun `CONTRACT.md` section 7): a teammate asks for an errand the app cannot do alone
//! (a GitHub invite, a CRM seat, a mailbox), a lead approves once, the engine Mac runs it. This file is the
//! wire shapes and the checks; the three commands are in `rust.rs`. Every input is re-validated here: the
//! TypeScript side is a convenience, not a gate.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::api::{self, Api};
use super::NetError;

/// The errand types kun accepts (`REQUEST_TYPES` in `src/lib/machine/contract.ts`).
pub const TYPES: [&str; 6] = ["github.invite", "slack.invite", "crm.user", "neon.member", "mailbox", "gist.share"];

/// Where a request stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "network/types.ts")]
pub enum RequestStatus {
    Pending,
    Approved,
    Done,
    Declined,
    Failed,
    /// A status a newer kun invented.
    #[serde(other)]
    Unknown,
}

/// One request, as kun's `MachineRequestView` (the payload is not carried: the app never reads it back).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "network/types.ts")]
pub struct MachineRequest {
    pub id: String,
    pub login: String,
    #[serde(rename = "type")]
    #[ts(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub workspace: Option<String>,
    pub status: RequestStatus,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub decided_by: Option<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
struct One {
    request: MachineRequest,
}

#[derive(Debug, Deserialize)]
struct Many {
    requests: Vec<MachineRequest>,
}

#[derive(Debug, Serialize)]
struct Create<'a> {
    #[serde(rename = "type")]
    kind: &'a str,
    payload: Payload<'a>,
}

#[derive(Debug, Serialize)]
struct Payload<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    workspace: Option<&'a str>,
}

#[derive(Debug, Serialize)]
struct Decide<'a> {
    decision: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    note: Option<&'a str>,
}

/// A workspace: lowercase letters, digits and `-`, 1 to 40 (kun's own pattern).
#[must_use]
pub fn valid_workspace(w: &str) -> bool {
    !w.is_empty() && w.len() <= 40 && w.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// A request id kun made (a cuid or uuid): letters, digits, `-` and `_`, up to 64.
#[must_use]
pub fn valid_request_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Files a request; kun answers the open one when this login already asked for the same errand.
///
/// # Errors
/// An unknown type, a bad or missing workspace (`crm.user` needs one), or a failed call.
pub async fn create(api: &impl Api, kind: &str, workspace: Option<&str>) -> Result<MachineRequest, NetError> {
    if !TYPES.contains(&kind) {
        return Err(NetError::Invalid("that is not a request type"));
    }
    let workspace = workspace.map(str::trim).filter(|w| !w.is_empty());
    if workspace.is_some_and(|w| !valid_workspace(w)) {
        return Err(NetError::Invalid("the workspace name is invalid"));
    }
    if kind == "crm.user" && workspace.is_none() {
        return Err(NetError::Invalid("a CRM request needs a workspace"));
    }
    let body = Create { kind, payload: Payload { workspace } };
    let got: One = api::post_json(api, "/api/machine/requests", &body).await?;
    Ok(got.request)
}

/// This login's own requests, newest first.
///
/// # Errors
/// From the transport.
pub async fn mine(api: &impl Api) -> Result<Vec<MachineRequest>, NetError> {
    let got: Many = api::get_json(api, "/api/machine/requests").await?;
    Ok(got.requests)
}

/// A lead's answer to a pending request. kun answers 403 to a login that may not decide, which comes back as
/// [`NetError::Forbidden`] so the card can hide itself.
///
/// # Errors
/// A bad id, an answer that is not `approve` or `decline`, a 403, or a failed call.
pub async fn decide(api: &impl Api, id: &str, decision: &str, note: Option<&str>) -> Result<MachineRequest, NetError> {
    if !valid_request_id(id) {
        return Err(NetError::Invalid("that is not a request id"));
    }
    if !matches!(decision, "approve" | "decline") {
        return Err(NetError::Invalid("decide with approve or decline"));
    }
    let note = note.map(str::trim).filter(|n| !n.is_empty());
    if note.is_some_and(|n| n.chars().count() > 500) {
        return Err(NetError::Invalid("the note is too long"));
    }
    let body = Decide { decision, note };
    match api::post_json::<One>(api, &format!("/api/machine/requests/{id}/decide"), &body).await {
        Ok(got) => Ok(got.request),
        Err(api::ApiError::Status { status: 403, .. }) => Err(NetError::Forbidden),
        Err(e) => Err(e.into()),
    }
}

#[cfg(test)]
#[path = "requests_test.rs"]
mod tests;
