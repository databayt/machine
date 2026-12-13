//! Live voice on the ChatGPT seat (machine#192): the seat's own voice mode, driven hidden, on the owner's single
//! ChatGPT account (no pooling). Before voice starts, the conversation's first message is kun's company brief
//! (`POST /api/machine/voice/brief`, kun#444), so ChatGPT answers as the company brain. The adapter (`chatgpt.js`,
//! `window.__kunWeb.voice`) holds every page detail; this file only sequences it: brief → fresh chat → voice.

use std::{fmt::Write as _, time::Duration};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::{
    ask::{ask_events, wait_ready},
    backend::Backend,
    eval::{ensure, eval_value},
    queries::{adapters_dir, find_seat, read_adapter},
    scripts::transcript_script,
    state::backend,
    types::WebError,
};
use crate::driver::Event;

pub(super) const SEAT: &str = "chatgpt";
const HOME: &str = "https://chatgpt.com/";
const BRIEF_PATH: &str = "/api/machine/voice/brief";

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
}

/// One turn of the voice conversation, from the chat the page writes.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub(super) struct VoiceTurn {
    pub role: String,
    pub text: String,
}

#[derive(Deserialize)]
struct BriefAnswer {
    brief: String,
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
    let _ = write!(
        out,
        "This is your briefing as Kun, databayt's company brain, for a spoken conversation that starts now. Use it for every answer, and say so when it does not cover something. Reply with only: {reply}"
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
    let skip = all.iter().position(|t| t.role == "assistant").map_or(all.len(), |i| i + 1);
    all.iter().skip(skip).filter(|t| !t.text.trim().is_empty() && matches!(t.role.as_str(), "user" | "assistant")).cloned().collect()
}

/// `window.__kunWeb.voice.<call>`, as a JSON string; `null` when the adapter or its voice part is missing.
fn voice_js(call: &str) -> String {
    format!("(function(){{try{{var w=window.__kunWeb;if(!w||!w.voice)return JSON.stringify(null);return JSON.stringify(w.voice.{call});}}catch(e){{return JSON.stringify({{error:String(e&&e.message||e)}});}}}})()")
}

async fn has_voice(b: &dyn Backend) -> bool {
    matches!(eval_value(b, SEAT, voice_js("state()")).await, Ok(Value::Object(_)))
}

async fn fetch_brief(dept: Option<&str>, repo: Option<&str>, lang: &str) -> Option<String> {
    let api = crate::network::api::HttpApi::from_process().ok()?;
    let body = json!({ "dept": dept, "repo": repo, "lang": lang, "size": "full" });
    match crate::network::api::post_json::<BriefAnswer>(&api, BRIEF_PATH, &body).await {
        Ok(a) => Some(a.brief),
        Err(e) => {
            tracing::debug!("voice: no company brief ({e}); starting with the context line only");
            None
        }
    }
}

/// Brief → fresh chat → voice. The seat stays hidden; its login lives in its own store.
pub(super) async fn start(b: &dyn Backend, dept: Option<&str>, repo: Option<&str>, lang: &str) -> Result<(), WebError> {
    let dir = adapters_dir(&crate::engine::kun_dir());
    let seat = find_seat(&dir, SEAT)?;
    let adapter = read_adapter(&dir, SEAT).ok_or_else(|| WebError::NoAdapter(seat.name.clone()))?;
    // The voice hooks are injected when the webview is created: a seat made before them is made again.
    if b.seat_exists(SEAT) && !has_voice(b).await {
        b.close_seat(SEAT);
    }
    ensure(b, SEAT, None)?;
    b.navigate_seat(SEAT, HOME)?;
    // The brief (~4 s on kun) is fetched while the fresh chat loads.
    let (brief, ready) = tokio::join!(fetch_brief(dept, repo, lang), async {
        tokio::time::sleep(Duration::from_millis(600)).await;
        wait_ready(b, SEAT, &adapter, &seat.name).await
    });
    ready?;
    let mut failed = None;
    ask_events(b, SEAT, &opening_message(brief.as_deref(), dept, repo, lang), &mut |e: Event| {
        if let Event::Error { message } = e {
            failed = Some(message);
        }
    })
    .await;
    if let Some(message) = failed {
        return Err(WebError::Page(message));
    }
    match eval_value(b, SEAT, voice_js("start()")).await? {
        Value::Bool(true) => Ok(()),
        _ => Err(WebError::Page("ChatGPT's voice button was not found".into())),
    }
}

pub(super) async fn state_of(b: &dyn Backend) -> Result<VoiceState, WebError> {
    Ok(parse_state(&eval_value(b, SEAT, voice_js("state()")).await?))
}

pub(super) async fn mute(b: &dyn Backend, on: bool) -> Result<(), WebError> {
    eval_value(b, SEAT, voice_js(&format!("mute({on})"))).await.map(|_| ())
}

/// Ends the call and returns what was said (the page writes the voice transcript into the chat).
pub(super) async fn end(b: &dyn Backend) -> Result<Vec<VoiceTurn>, WebError> {
    let _ = eval_value(b, SEAT, voice_js("end()")).await;
    tokio::time::sleep(Duration::from_millis(1500)).await;
    let dir = adapters_dir(&crate::engine::kun_dir());
    let adapter = read_adapter(&dir, SEAT).unwrap_or_default();
    let v = eval_value(b, SEAT, transcript_script(&adapter)).await?;
    let all: Vec<VoiceTurn> = serde_json::from_value(v["turns"].clone()).unwrap_or_default();
    Ok(voice_turns(&all))
}

/// One start at a time: a second press while the seat is being briefed is refused, not raced.
static STARTING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
pub(super) async fn web_voice_start(dept: Option<String>, repo: Option<String>, lang: String) -> Result<(), WebError> {
    use std::sync::atomic::Ordering;
    let lang = if lang == "en" { "en" } else { "ar" };
    if STARTING.swap(true, Ordering::AcqRel) {
        return Err(WebError::Busy(SEAT.into()));
    }
    let out = start(backend()?.as_ref(), dept.as_deref(), repo.as_deref(), lang).await;
    STARTING.store(false, Ordering::Release);
    out
}

#[tauri::command]
pub(super) async fn web_voice_state() -> Result<VoiceState, WebError> {
    state_of(backend()?.as_ref()).await
}

#[tauri::command]
pub(super) async fn web_voice_mute(on: bool) -> Result<(), WebError> {
    mute(backend()?.as_ref(), on).await
}

#[tauri::command]
pub(super) async fn web_voice_end() -> Result<Vec<VoiceTurn>, WebError> {
    end(backend()?.as_ref()).await
}
