//! The wire between the proxy (`Kun --mcp computer`) and the app: one JSON line each way.
//!
//! ```text
//! -> {"token": "...", "tool": "left_click", "args": {...}}
//! <- {"ok": true, "content": [{"type": "text", "text": "..."}, {"type": "image", "data": "<base64>", "mime": "image/png"}]}
//! <- {"ok": false, "content": [...outputs so far...], "error": {"code": "not_granted", "message": "..."}}
//! ```

use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use ts_rs::TS;

/// Why the app refused or could not do a call. The names are the wire's and the agent reads them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "computer/types.ts")]
pub enum ErrorCode {
    PermissionDenied,
    NotGranted,
    FullControlRequired,
    FrontmostNotGranted,
    SecureInputActive,
    PasswordField,
    SystemComboBlocked,
    Unsupported,
    AxWindowUnresolvable,
    BadArgs,
    UnknownCaller,
    /// The person pressed Stop (or Esc twice): the run is over.
    Stopped,
    /// The person was asked about this action and did not say yes.
    Declined,
    /// Kun never does this, whoever asks.
    Refused,
    /// The same action too many times in a row.
    Repeated,
    /// What the person said yes to is not there any more.
    ScreenChanged,
    /// The OS call failed for a reason none of the others names.
    Failed,
}

/// A refusal or failure, with the sentence the agent reads.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Fail {
    pub code: ErrorCode,
    pub message: String,
}

impl Fail {
    pub(super) fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self { code, message: message.into() }
    }

    pub(super) fn bad(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::BadArgs, message)
    }
}

impl fmt::Display for Fail {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:?}: {}", self.code, self.message)
    }
}

/// One piece of a result: text, or a picture as base64.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Content {
    Text { text: String },
    Image { data: String, mime: String },
}

impl Content {
    pub(super) fn text(text: impl Into<String>) -> Self {
        Self::Text { text: text.into() }
    }
}

/// A call from the proxy. `Debug` hides the token: it must never reach a log.
#[derive(Clone, Serialize, Deserialize)]
pub struct Request {
    pub token: String,
    pub tool: String,
    #[serde(default)]
    pub args: Value,
}

impl fmt::Debug for Request {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Request").field("token", &"<hidden>").field("tool", &self.tool).field("args", &self.args).finish()
    }
}

/// The app's answer. A failure may still carry the outputs a batch produced before it stopped.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct Response {
    pub ok: bool,
    #[serde(default)]
    pub content: Vec<Content>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<Fail>,
}

impl Response {
    pub(super) fn success(content: Vec<Content>) -> Self {
        Self { ok: true, content, error: None }
    }

    pub(super) fn failure(content: Vec<Content>, error: Fail) -> Self {
        Self { ok: false, content, error: Some(error) }
    }
}
