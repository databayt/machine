//! sales — the outreach line and its chats, as kun passes them on (`/api/machine/sales/line` and `/chats`). The line's
//! secret lives on kun; here are the shapes, the checks on what the app may ask, and the readers that rebuild every answer
//! field by field, so a field the line adds later never reaches the screen.

use serde::Serialize;
use serde_json::{Value, json};
use ts_rs::TS;

use super::{
    parse::{bad, count, list, opt_text, parse_json, text_of},
    types::SalesError,
    validation::{valid_company_id, valid_wave},
};

/// The most a daily cap can be set to (the line itself refuses more).
pub const MAX_CAP: u32 = 500;
/// The most chats and messages one answer keeps.
const MAX_CHATS: usize = 500;
const MAX_MESSAGES: usize = 200;
const MAX_BODY: usize = 4000;

/// The line as it is now: whether it sends, its daily cap and quiet hours, and the waves that are stopped.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct LineState {
    pub paused: bool,
    pub daily_cap: u32,
    pub quiet_start: String,
    pub quiet_end: String,
    pub tz: String,
    pub stopped_waves: Vec<String>,
    /// How many it has sent today.
    pub sent_today: u32,
}

/// One live chat: its phone is masked at the source and masked again here; `mode` is `agent` or `human`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct ChatRow {
    pub company_id: String,
    pub phone_masked: String,
    pub wave: String,
    /// `new`, `warm`, `discovery`, `handoff` or `stopped`.
    pub stage: String,
    pub mode: String,
    pub last_at: String,
    /// `in` (the school wrote last), `out` (the agent) or `human`.
    pub last_from: String,
    pub opted_out: bool,
}

/// One message of a chat, oldest first.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub direction: String,
    pub text: String,
    pub by: String,
    pub status: String,
    pub created_at: String,
}

/// What the app may ask of the line. Pausing and stopping only make it quieter; the rest make it send more.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LineAction {
    Pause,
    Resume,
    StopWave(String),
    StartWave(String),
    SetCap(u32),
}

impl LineAction {
    /// # Errors
    /// When the action is unknown, a wave action has no valid wave, or a cap is missing or past [`MAX_CAP`].
    pub fn new(action: &str, wave: Option<&str>, cap: Option<u32>) -> Result<Self, SalesError> {
        let wave = || wave.filter(|w| valid_wave(w)).map(str::to_owned).ok_or_else(|| bad("not a wave"));
        match action {
            "pause" => Ok(Self::Pause),
            "resume" => Ok(Self::Resume),
            "stopWave" => wave().map(Self::StopWave),
            "startWave" => wave().map(Self::StartWave),
            "setCap" => cap.filter(|c| *c <= MAX_CAP).map(Self::SetCap).ok_or_else(|| bad("not a daily cap")),
            _ => Err(bad("not something the line can do")),
        }
    }

    /// Whether the change lets the line send more than it did, so it needs a yes first.
    #[must_use]
    pub fn sends_more(&self) -> bool {
        matches!(self, Self::Resume | Self::StartWave(_) | Self::SetCap(_))
    }

    #[must_use]
    pub fn body(&self) -> Value {
        match self {
            Self::Pause => json!({ "action": "pause" }),
            Self::Resume => json!({ "action": "resume" }),
            Self::StopWave(w) => json!({ "action": "stopWave", "wave": w }),
            Self::StartWave(w) => json!({ "action": "startWave", "wave": w }),
            Self::SetCap(c) => json!({ "action": "setCap", "cap": c }),
        }
    }
}

/// Who answers a chat.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChatAction {
    Takeover,
    Giveback,
}

impl ChatAction {
    /// # Errors
    /// When it is neither `takeover` nor `giveback`.
    pub fn new(action: &str) -> Result<Self, SalesError> {
        match action {
            "takeover" => Ok(Self::Takeover),
            "giveback" => Ok(Self::Giveback),
            _ => Err(bad("not something a chat can do")),
        }
    }

    #[must_use]
    pub const fn word(self) -> &'static str {
        match self {
            Self::Takeover => "takeover",
            Self::Giveback => "giveback",
        }
    }
}

/// A company id the chats routes accept.
///
/// # Errors
/// When it is not a UUID.
pub(super) fn check_company(id: &str) -> Result<(), SalesError> {
    if valid_company_id(id) { Ok(()) } else { Err(bad("not a school")) }
}

fn clip(s: String, max: usize) -> String {
    if s.chars().count() <= max { s } else { s.chars().take(max).collect() }
}

/// A phone the line already masked, masked again when a run of seven digits or more slipped through: only the last two stay.
#[must_use]
pub fn mask_phone(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut run = String::new();
    let flush = |run: &mut String, out: &mut String| {
        if run.len() >= 7 {
            out.extend(std::iter::repeat_n('•', run.len() - 2));
            out.push_str(&run[run.len() - 2..]);
        } else {
            out.push_str(run);
        }
        run.clear();
    };
    for c in s.chars() {
        if c.is_ascii_digit() {
            run.push(c);
        } else {
            flush(&mut run, &mut out);
            out.push(c);
        }
    }
    flush(&mut run, &mut out);
    out
}

/// The line out of kun's `{ "line": {...} }`; anything unreadable is the default (running, no cap).
#[must_use]
pub fn parse_line(text: &str) -> LineState {
    let Some(v) = parse_json(text) else { return LineState::default() };
    let l = v.get("line").filter(|l| l.is_object()).unwrap_or(&v);
    LineState {
        paused: l.get("paused").and_then(Value::as_bool).unwrap_or(false),
        daily_cap: count(l, "dailyCap").min(MAX_CAP),
        sent_today: count(l, "sentToday"),
        quiet_start: clip(text_of(l, "quietStart"), 8),
        quiet_end: clip(text_of(l, "quietEnd"), 8),
        tz: clip(text_of(l, "tz"), 64),
        stopped_waves: l.get("stoppedWaves").and_then(Value::as_array).map_or_else(Vec::new, |a| a.iter().filter_map(Value::as_str).filter(|w| valid_wave(w)).take(200).map(str::to_owned).collect()),
    }
}

/// The chats out of `{ "chats": [...] }`; a row with no valid company id is dropped.
#[must_use]
pub fn parse_chats(text: &str) -> Vec<ChatRow> {
    let Some(v) = parse_json(text) else { return Vec::new() };
    list(&v, "chats")
        .iter()
        .filter(|c| valid_company_id(&text_of(c, "companyId")))
        .take(MAX_CHATS)
        .map(|c| ChatRow {
            company_id: text_of(c, "companyId"),
            phone_masked: mask_phone(&clip(text_of(c, "phoneMasked"), 40)),
            wave: clip(text_of(c, "wave"), 64),
            stage: clip(text_of(c, "stage"), 32).to_lowercase(),
            mode: if text_of(c, "mode") == "human" { "human" } else { "agent" }.to_owned(),
            last_at: clip(text_of(c, "lastAt"), 40),
            last_from: clip(text_of(c, "lastFrom"), 16),
            opted_out: c.get("optedOut").and_then(Value::as_bool).unwrap_or(false),
        })
        .collect()
}

/// The last 200 messages out of `{ "messages": [...] }`, oldest first.
#[must_use]
pub fn parse_messages(text: &str) -> Vec<ChatMessage> {
    let Some(v) = parse_json(text) else { return Vec::new() };
    let all = list(&v, "messages");
    all[all.len().saturating_sub(MAX_MESSAGES)..]
        .iter()
        .map(|m| ChatMessage {
            direction: clip(text_of(m, "direction"), 16),
            text: clip(text_of(m, "text"), MAX_BODY),
            by: clip(text_of(m, "by"), 64),
            status: clip(text_of(m, "status"), 32),
            created_at: clip(opt_text(m, "createdAt").unwrap_or_else(|| text_of(m, "at")), 40),
        })
        .collect()
}

#[cfg(test)]
#[path = "line_test.rs"]
mod tests;
