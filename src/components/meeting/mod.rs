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

use crate::{
    network::api::{Api, ApiError, HttpApi, post_json},
    voice::VoiceError,
};

mod actions;
mod agreed;
mod agreed_actions;
mod agreed_plan;
mod agreed_types;
pub mod replay;
mod summary;
mod transcript;
mod transcript_event;
mod transcript_md;
mod transcript_save;
mod transcript_tap;
mod transcript_types;
mod transcript_wire;

#[derive(Debug, thiserror::Error)]
pub enum MeetError {
    #[error("meetings are not set up on kun yet")]
    NotSetUp,
    #[error("{0}")]
    Invalid(&'static str),
    #[error(transparent)]
    Api(#[from] ApiError),
    #[error(transparent)]
    Voice(#[from] VoiceError),
    #[error(transparent)]
    File(#[from] crate::ending::EndingError),
    #[error("هناك نص يعمل بالفعل · a transcript is already running")]
    Busy,
    #[error("لا يوجد نص بهذا الرقم · there is no such transcript")]
    Unknown,
    #[error("عدد المتحدثين كبير · a transcript follows 12 voices at most")]
    TooMany,
    #[error(
        "قسم خاص: لا يخرج ما قيل فيه من هذا الجهاز · private department: nothing said in it leaves this computer"
    )]
    Private,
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
    /// The public page where an outside guest joins from a browser, when kun gives one.
    #[serde(default)]
    #[ts(optional)]
    pub guest_url: Option<String>,
}

/// The guest link of one meeting, made before the event exists.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "meeting/types.ts")]
pub struct MeetLink {
    pub room: String,
    pub guest_url: String,
}

#[derive(Serialize)]
struct MeetRequest<'a> {
    uid: &'a str,
}

#[derive(Serialize)]
struct LinkRequest<'a> {
    uid: &'a str,
    lang: &'a str,
}

fn check_uid(uid: &str) -> Result<(), MeetError> {
    let n = uid.chars().count();
    if !(1..=255).contains(&n) || uid.chars().any(char::is_control) {
        return Err(MeetError::Invalid(
            "the event id must be 1 to 255 characters",
        ));
    }
    Ok(())
}

/// Asks kun for a ticket to the room of the event `uid`; pure over the transport.
///
/// # Errors
/// On a bad uid, a 503 (kun has no `LiveKit` configured), or a failed call.
pub async fn join_with(api: &impl Api, uid: &str) -> Result<MeetTicket, MeetError> {
    check_uid(uid)?;
    match post_json(api, "/api/machine/meet", &MeetRequest { uid }).await {
        Ok(t) => Ok(t),
        Err(ApiError::Status { status: 503, .. }) => Err(MeetError::NotSetUp),
        Err(e) => Err(e.into()),
    }
}

/// Asks kun for the guest link of the meeting of event `uid`, before the event is saved; `lang` is
/// `en` or `ar` (anything else is `en`). Pure over the transport.
///
/// # Errors
/// On a bad uid, a 503 (kun has no `LiveKit` configured), or a failed call.
pub async fn link_with(api: &impl Api, uid: &str, lang: &str) -> Result<MeetLink, MeetError> {
    check_uid(uid)?;
    let lang = if lang == "ar" { "ar" } else { "en" };
    match post_json(api, "/api/machine/meet/link", &LinkRequest { uid, lang }).await {
        Ok(l) => Ok(l),
        Err(ApiError::Status { status: 503, .. }) => Err(MeetError::NotSetUp),
        Err(e) => Err(e.into()),
    }
}

/// `join` — a ticket to the meeting of a calendar event (its UID).
#[tauri::command]
async fn join(uid: String) -> Result<MeetTicket, MeetError> {
    join_with(&HttpApi::from_process()?, &uid).await
}

/// `link` — the guest link of the meeting of a calendar event (its UID), `lang` `en` or `ar`.
#[tauri::command]
async fn link(uid: String, lang: String) -> Result<MeetLink, MeetError> {
    link_with(&HttpApi::from_process()?, &uid, &lang).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("meeting")
        .invoke_handler(tauri::generate_handler![
            join,
            link,
            actions::transcript_start,
            actions::transcript_feed,
            actions::transcript_end_track,
            actions::transcript_stop,
            actions::transcript_may_save,
            actions::transcript_append,
            actions::transcript_summary,
            actions::transcript_place,
            agreed_actions::agreed_open,
            agreed_actions::agreed_plan,
            agreed_actions::agreed_file,
            agreed_actions::agreed_mark,
            agreed_actions::agreed_join
        ])
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
