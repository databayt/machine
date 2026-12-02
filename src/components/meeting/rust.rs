//! meeting — joins a call: asks kun for a one-time ticket to the room of a calendar event.
//!
//! kun holds the `LiveKit` keys; this machine only receives a short-lived token for one room.
//! The page opens the room itself with `url` + `token` (camera and microphone are asked then).

use serde::{Deserialize, Serialize};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use ts_rs::TS;

use crate::network::api::{Api, ApiError, HttpApi, post_json};

#[derive(Debug, thiserror::Error)]
pub enum MeetError {
    #[error("meetings are not set up on kun yet")]
    NotSetUp,
    #[error("{0}")]
    Invalid(&'static str),
    #[error(transparent)]
    Api(#[from] ApiError),
}

impl Serialize for MeetError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// What it takes to enter one room.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "meeting/types.ts")]
pub struct MeetTicket {
    /// The `LiveKit` server, `wss://…`.
    pub url: String,
    pub token: String,
    pub room: String,
    /// RFC 3339: when the token stops working.
    pub expires_at: String,
}

#[derive(Serialize)]
struct MeetRequest<'a> {
    uid: &'a str,
}

/// Asks kun for a ticket to the room of the event `uid`; pure over the transport.
///
/// # Errors
/// On a bad uid, a 503 (kun has no `LiveKit` configured), or a failed call.
pub async fn join_with(api: &impl Api, uid: &str) -> Result<MeetTicket, MeetError> {
    let n = uid.chars().count();
    if !(1..=255).contains(&n) || uid.chars().any(char::is_control) {
        return Err(MeetError::Invalid("the event id must be 1 to 255 characters"));
    }
    match post_json(api, "/api/machine/meet", &MeetRequest { uid }).await {
        Ok(t) => Ok(t),
        Err(ApiError::Status { status: 503, .. }) => Err(MeetError::NotSetUp),
        Err(e) => Err(e.into()),
    }
}

/// `join` — a ticket to the meeting of a calendar event (its UID).
#[tauri::command]
async fn join(uid: String) -> Result<MeetTicket, MeetError> {
    join_with(&HttpApi::from_process()?, &uid).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("meeting")
        .invoke_handler(tauri::generate_handler![join])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
