use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// One row of kun's `adapters/index.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct Seat {
    pub id: String,
    pub name: String,
    pub url: String,
}

/// A seat with what this machine knows about it right now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct SeatInfo {
    pub id: String,
    pub name: String,
    pub url: String,
    /// Its webview exists (visible or parked).
    pub open: bool,
    /// kun ships its adapter, so ask / status / transcript work.
    pub adapter: bool,
}

/// `web_seats`: the seats, or why there are none.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct SeatList {
    pub seats: Vec<SeatInfo>,
    /// kun has no `scripts/web/adapters/index.json` here (or it is damaged): update the kun checkout.
    pub missing: bool,
}

/// Where the Brainstorm page's content box is, in window (logical) pixels.
#[derive(Debug, Clone, Copy, PartialEq, Deserialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// What the adapter says about the page, plus the address it is on.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "brainstorm/types.ts")]
#[allow(clippy::struct_excessive_bools)] // the adapter's four answers, as the contract names them
pub struct SeatStatus {
    /// The adapter is loaded in the page (false while it loads, or when kun has none).
    pub adapter: bool,
    pub ready: bool,
    pub needs_login: bool,
    /// The limit message when the site says the free quota is used up.
    pub limit: Option<String>,
    pub busy: bool,
    pub url: Option<String>,
    /// The page is another site's: a step of the sign-in (Google, Apple, the site's account host).
    pub away: bool,
}

/// One turn of the conversation on the page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct Turn {
    pub role: String,
    pub text: String,
}

#[derive(Debug, thiserror::Error)]
pub enum WebError {
    #[error("unknown seat `{0}`")]
    UnknownSeat(String),
    #[error("kun has no web adapters here yet; update the kun checkout")]
    NoIndex,
    #[error("kun has no adapter for {0} yet; update the kun checkout")]
    NoAdapter(String),
    #[error("the {0} seat is not open")]
    NotOpen(String),
    #[error("the app window is not available")]
    NoWindow,
    #[error("the web seats are not ready yet")]
    NoBackend,
    #[error("{0} is busy with another ask")]
    Busy(String),
    #[error("prompt is empty or too large")]
    BadPrompt,
    #[error("that page cannot be shown here")]
    BadPage,
    #[error("the page did not answer in time")]
    Timeout,
    #[error("the page went away")]
    Gone,
    #[error("{0}")]
    Page(String),
    #[error("{0}")]
    Webview(String),
}

impl Serialize for WebError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// A task page: a sign-in page the app drives (kun's `scripts/web/tasks/index.json`: `{id, url}`).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct TaskPage {
    pub id: String,
    pub url: String,
}

/// What `web_signin` did for one seat. `reason` is a short kebab word, never a secret: `signed-in`, or why not
/// (`no-keychain`, `restricted`, `captcha`, `signup`, `blocked`, `unknown`, `no-account`, `no-code`, `rejected`, `stuck`, …).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct SigninResult {
    pub id: String,
    pub ok: bool,
    pub reason: String,
}

/// One saved turn of a seat thread: what the person said, or what the seat answered.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct SeatTurn {
    /// `user` or `assistant`.
    pub role: String,
    pub text: String,
    /// Milliseconds since the epoch.
    #[ts(type = "number")]
    pub at: u64,
}

/// One home chat's conversation on a seat, saved under `~/.kun/machine/seat-threads/<id>.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct SeatThread {
    pub id: String,
    pub seat: String,
    /// The seat's own address of the conversation, once the seat has opened one.
    pub url: Option<String>,
    pub title: String,
    /// Milliseconds since the epoch.
    #[ts(type = "number")]
    pub updated: u64,
    pub turns: Vec<SeatTurn>,
}

/// A row of `seat_threads`: a thread without its turns.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct SeatThreadSummary {
    pub id: String,
    pub seat: String,
    pub title: String,
    /// Milliseconds since the epoch.
    #[ts(type = "number")]
    pub updated: u64,
    pub turns: u32,
}

/// The thread an ask belongs to: the home chat's id, and the person's own words (the prompt may carry a brief).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "brainstorm/types.ts")]
pub struct ThreadAsk {
    pub id: String,
    pub said: String,
}
