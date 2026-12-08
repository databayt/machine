use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// A request a client left in `in/`.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Request {
    pub id: String,
    pub seat: String,
    pub prompt: String,
    #[serde(default)]
    pub created_at: Option<String>,
    /// The bus token of the run that asks (`KUN_BUS_RUN`). Absent: the old request, which stands.
    #[serde(default)]
    pub from: Option<String>,
}

/// What Machine leaves in `out/`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Reply {
    pub id: String,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    /// Absolute paths of what a picture request made.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub files: Option<Vec<String>>,
}

impl Reply {
    pub(super) fn answer(id: &str, text: String) -> Self {
        Self { id: id.to_owned(), ok: true, text: Some(text), error: None, files: None }
    }

    pub(super) fn failure(id: &str, error: impl Into<String>) -> Self {
        Self { id: id.to_owned(), ok: false, text: None, error: Some(error.into()), files: None }
    }
}

/// `door_status` — whether the door is open and how many requests wait.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "door/types.ts")]
pub struct DoorStatus {
    pub open: bool,
    pub dir: String,
    /// Requests in `in/`.
    pub waiting: u32,
    /// Requests being asked right now.
    pub working: u32,
}

#[derive(Serialize, Deserialize)]
pub(super) struct Alive {
    pub(super) pid: u32,
    pub(super) at: u64,
    /// The bus version this app speaks (0 or absent: none).
    #[serde(default)]
    pub(super) bus: u8,
}
