use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::driver::DriverKind;

/// What a bus request came to, as the chat shows it (`bus://result`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "door/types.ts")]
pub enum BusKind {
    /// An agent's note to the chat: it only displays.
    Post,
    /// Another agent's answer to a request.
    Answer,
    /// A picture an image seat made.
    Image,
}

/// The payload of the `bus://result` event.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "door/types.ts")]
pub struct BusResult {
    /// The chat run the request came from (a child's post maps to the root chat run).
    pub job_id: String,
    pub kind: BusKind,
    /// The driver, seat or image seat id it came from.
    pub from: String,
    pub title: String,
    pub text: String,
    pub files: Vec<String>,
    pub ok: bool,
    pub private: bool,
}

/// What `bus_image` returns for the person's own /image.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "door/types.ts")]
pub struct BusImage {
    pub ok: bool,
    pub file: Option<String>,
    pub seat: String,
    pub error: Option<String>,
}

/// One agent's answer to a question put to several (`panel`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "door/types.ts")]
pub struct PanelAnswer {
    /// Who was asked, as the chat names them.
    pub asked: String,
    /// The driver or seat that answered: another one when the one asked could not.
    pub from: String,
    pub name: String,
    pub ok: bool,
    /// The answer, or why there is none.
    pub text: String,
}

/// What a request asks for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Target {
    Agent(DriverKind),
    Image(String),
    /// A post to the chat.
    Chat,
    /// A web seat (a request without `target`).
    Seat,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Review,
    Work,
}

/// A bus request as the client wrote it (`target` present).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BusRequest {
    pub id: String,
    pub target: Target,
    pub prompt: String,
    pub mode: Mode,
    pub from: Option<String>,
    pub title: String,
    pub ratio: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct Raw {
    pub(super) id: String,
    pub(super) target: String,
    #[serde(default)]
    pub(super) prompt: String,
    #[serde(default)]
    pub(super) mode: Option<String>,
    #[serde(default)]
    pub(super) from: Option<String>,
    #[serde(default)]
    pub(super) title: Option<String>,
    #[serde(default)]
    pub(super) ratio: Option<String>,
}
