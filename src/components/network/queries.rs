use std::time::Duration;

use super::{
    api::{self, Api},
    model::{MessageBody, MessageKind, OutgoingMessage, TeamResponse},
    types::NetError,
    validation::{valid_task_id, valid_to},
};

/// The whole roster, kept in memory 10 s and on disk (no max age: an old list beats an empty one,
/// the page marks stale machines offline by their last-seen time). Keyed by the API base URL so a
/// dev build and production never share a snapshot. A changed answer follows as `team://fresh`.
pub(super) static ROSTER: crate::ttl::swr::Swr<String, TeamResponse> =
    crate::ttl::swr::Swr::new("team", Duration::from_secs(10));

/// The path of the team call: no department = the whole roster in one call.
///
/// # Errors
/// `NetError::Invalid` when the department name is not valid.
pub fn team_path(department: Option<&str>) -> Result<String, NetError> {
    match department {
        None => Ok("/api/machine/team".to_owned()),
        Some(d) if crate::pack::valid_name(d) => Ok(format!("/api/machine/team?department={d}")),
        Some(_) => Err(NetError::Invalid("department name is invalid")),
    }
}

/// kun's team answer, over the transport (so a mock tests it).
///
/// # Errors
/// On an invalid department or a failed call.
pub async fn team_with(api: &impl Api, department: Option<&str>) -> Result<TeamResponse, NetError> {
    Ok(api::get_json(api, &team_path(department)?).await?)
}

/// Checks and sends a message; pure over the transport, so it is tested with a mock.
///
/// # Errors
/// On a bad recipient, empty or oversized text, a bad task id, or a failed call.
pub async fn send_with(
    api: &impl Api,
    to: &str,
    kind: MessageKind,
    text: &str,
    task_id: Option<String>,
) -> Result<(), NetError> {
    let text = text.trim();
    if !valid_to(to) {
        return Err(NetError::Invalid("recipient must be a kun login"));
    }
    if text.is_empty() || text.chars().count() > 4000 {
        return Err(NetError::Invalid("message must be 1 to 4000 characters"));
    }
    if task_id.as_deref().is_some_and(|id| !valid_task_id(id)) {
        return Err(NetError::Invalid("task id is invalid"));
    }
    let msg = OutgoingMessage {
        to,
        kind,
        body: MessageBody {
            text: text.to_owned(),
            task_id,
            request_id: None,
        },
    };
    api::post_json::<serde_json::Value>(api, "/api/machine/messages", &msg).await?;
    Ok(())
}
