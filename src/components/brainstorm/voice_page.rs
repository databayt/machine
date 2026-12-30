//! What the voice seat's page is asked and what it answers: the shapes, the opening message and the turn filter.

use std::fmt::Write as _;

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// What the page reports ~10 times a second while voice runs.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(super) struct VoiceState {
    /// A WebRTC call is up.
    pub active: bool,
    /// Loudness of ChatGPT's voice, 0..1 (for the orb).
    pub level: f32,
    /// The page's voice-limit line, when it shows one.
    pub limit: Option<String>,
    /// The page holds a live microphone (a call needs one).
    #[serde(default)]
    pub mic: bool,
    /// The page's audio engine state (`running`, `suspended`, `none`): suspended means no sound reaches the person.
    #[serde(default)]
    pub audio: String,
}

/// One turn of the voice conversation, from the chat the page writes.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub(super) struct VoiceTurn {
    pub role: String,
    pub text: String,
}

/// The first message: the brief, then one instruction. Without a brief, the context line alone.
#[must_use]
pub(super) fn opening_message(brief: Option<&str>, dept: Option<&str>, repo: Option<&str>, lang: &str) -> String {
    let mut out = String::new();
    if let Some(b) = brief.map(str::trim).filter(|b| !b.is_empty()) {
        out.push_str(b);
        out.push_str("\n\n");
    }
    let place = match (dept, repo) {
        (Some(d), Some(r)) => format!("The person is in the {d} department, working on the {r} repository."),
        (Some(d), None) => format!("The person is in the {d} department."),
        (None, Some(r)) => format!("The person is working on the {r} repository."),
        (None, None) => String::new(),
    };
    if !place.is_empty() {
        out.push_str(&place);
        out.push('\n');
    }
    let reply = if lang == "ar" { "جاهز" } else { "Ready" };
    let who = if crate::space::own() { "Kun, the person's own assistant," } else { "Kun, databayt's company brain," };
    let _ = write!(
        out,
        "This is your briefing as {who} for a spoken conversation that starts now. Use it for every answer, and say so when it does not cover something. Reply with only: {reply}"
    );
    out
}

/// The page's state answer, decoded; anything unexpected reads as "no call".
#[must_use]
pub(super) fn parse_state(v: &Value) -> VoiceState {
    serde_json::from_value(v.clone()).unwrap_or_default()
}

/// The voice turns only: the brief and its one-word reply (the first exchange) are not part of the talk.
#[must_use]
pub(super) fn voice_turns(all: &[VoiceTurn]) -> Vec<VoiceTurn> {
    // The brief is the first user turn. ChatGPT may write the call's first words into the same reply as its "Ready"
    // (seen 2026-12-13), so that reply stays, minus its first line when that line is the ready word.
    let Some(brief) = all.iter().position(|t| t.role == "user") else { return Vec::new() };
    let mut out = Vec::new();
    let mut first_reply = true;
    for t in &all[brief + 1..] {
        if !matches!(t.role.as_str(), "user" | "assistant") {
            continue;
        }
        let mut text = t.text.trim().to_owned();
        if first_reply && t.role == "assistant" {
            first_reply = false;
            let (head, rest) = text.split_once('\n').unwrap_or((text.as_str(), ""));
            if is_ready_word(head) {
                text = String::from(rest.trim());
            }
        }
        if !text.is_empty() {
            out.push(VoiceTurn { role: t.role.clone(), text });
        }
    }
    out
}

/// The one-word answer to the brief ("Ready" / "جاهز"), with any punctuation.
fn is_ready_word(line: &str) -> bool {
    let w: String = line.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase();
    w == "ready" || w == "جاهز"
}

/// `window.__kunWeb.voice.<call>`, as a JSON string; `null` when the adapter or its voice part is missing.
pub(super) fn voice_js(call: &str) -> String {
    format!("(function(){{try{{var w=window.__kunWeb;if(!w||!w.voice)return JSON.stringify(null);return JSON.stringify(w.voice.{call});}}catch(e){{return JSON.stringify({{error:String(e&&e.message||e)}});}}}})()")
}

/// A failure as one word for the metrics (never the page's own words).
#[must_use]
pub(super) fn failure_kind(e: &str) -> &'static str {
    let e = e.to_lowercase();
    if e.contains("limit") {
        "limit"
    } else if e.contains("login") || e.contains("signed you out") {
        "login"
    } else if e.contains("busy") {
        "busy"
    } else if e.contains("voice button") {
        "button"
    } else if e.contains("did not start") {
        "call"
    } else if e.contains("did not answer") || e.contains("not ready") {
        "briefing"
    } else if e.contains("send") {
        "send"
    } else {
        "other"
    }
}
