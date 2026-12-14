//! Live voice on the ChatGPT seat (machine#192): the seat's own voice mode, driven hidden, on the owner's single
//! ChatGPT account (no pooling). Before voice starts, the conversation's first message is kun's company brief
//! (`POST /api/machine/voice/brief`, kun#444), so ChatGPT answers as the company brain. The adapter (`chatgpt.js`,
//! `window.__kunWeb.voice`) holds every page detail; this file only sequences it: brief → fresh chat → voice.

use std::{
    io::Write as _,
    sync::Mutex,
    time::{Duration, Instant},
};

use serde::Deserialize;
use serde_json::{Value, json};

use super::{
    ask::wait_ready,
    backend::Backend,
    config::{POLL_EVERY, THREAD_GAP},
    eval::{ensure, eval_value},
    queries::{adapters_dir, find_seat, read_adapter},
    scripts::{send_script, status_from, status_script, transcript_script},
    state::{SeatGuard, state},
    types::WebError,
    voice_page::{VoiceState, VoiceTurn, opening_message, parse_state, voice_js, voice_turns},
};

pub(super) const SEAT: &str = "chatgpt";
pub(super) const HOME: &str = "https://chatgpt.com/";
const BRIEF_PATH: &str = "/api/machine/voice/brief";
/// The longest ChatGPT may take to answer the briefing with its one word.
const BRIEF_REPLY_LIMIT: Duration = Duration::from_secs(90);

/// Where the voice seat lives while a call runs: full size inside the window, underneath the app's page (see
/// `place_seat_behind`), so ChatGPT lays out and renders as normal. `KUN_VOICE_RECT="x y w h"` overrides it (tests).
pub(super) fn voice_rect() -> super::types::Rect {
    let n: Vec<f64> = std::env::var("KUN_VOICE_RECT").unwrap_or_default().split_whitespace().filter_map(|s| s.parse().ok()).collect();
    match n.as_slice() {
        [x, y, width, height] => super::types::Rect { x: *x, y: *y, width: *width, height: *height },
        _ => super::types::Rect { x: 0.0, y: 0.0, width: 1100.0, height: 760.0 },
    }
}

/// The step the start is on, for the overlay's status line (`web_voice_progress`).
static PROGRESS: Mutex<String> = Mutex::new(String::new());

/// Records a step: shown on the overlay and appended to `~/.kun/machine/voice-seat.log` (steps and counts only, never
/// the words of the brief or the answer).
fn step(text: &str) {
    if let Ok(mut p) = PROGRESS.lock() {
        text.clone_into(&mut p);
    }
    tracing::info!("voice seat: {text}");
    let Ok(dir) = crate::pack::machine_dir() else { return };
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("voice-seat.log")) {
        let _ = writeln!(f, "{} {text}", unix_now());
    }
}

pub(super) fn progress() -> String {
    PROGRESS.lock().map(|p| p.clone()).unwrap_or_default()
}

fn unix_now() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    format!("{secs}")
}

#[derive(Deserialize)]
struct BriefAnswer {
    brief: String,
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

/// Brief → fresh chat → voice. The seat stays hidden; its login lives in its own store. Every step is reported.
#[allow(clippy::too_many_lines)] // one linear script, brief to voice, each step reported
pub(super) async fn start(b: &dyn Backend, dept: Option<&str>, repo: Option<&str>, lang: &str) -> Result<(), WebError> {
    let dir = adapters_dir(&crate::engine::kun_dir());
    let seat = find_seat(&dir, SEAT)?;
    let adapter = read_adapter(&dir, SEAT).ok_or_else(|| WebError::NoAdapter(seat.name.clone()))?;
    // A person pressing a button is human pace: the thread gap (10 s), not the scripts' 45 s.
    let began_all = Instant::now();
    let guard = SeatGuard::take_with(SEAT, Instant::now(), THREAD_GAP)?;
    if !guard.wait.is_zero() {
        step(&format!("pacing: waiting {} s", guard.wait.as_secs()));
        tokio::time::sleep(guard.wait).await;
    }
    // The adapter (voice hooks, send) is injected when the webview is created, so every call gets a new one: the newest
    // script, hooks in place before the page's own code, and a fresh chat. The login lives in the seat's store.
    if b.seat_exists(SEAT) {
        b.close_seat(SEAT);
    }
    ensure(b, SEAT, None)?;
    // WebKit freezes a hidden webview (no frames, no timers, `visibilityState` hidden): ChatGPT then neither sends
    // nor plays audio. The voice seat stays "visible" as a sliver the person cannot see (measured: hidden → 0
    // frames; this → ticking). See machine#192.
    b.place_seat_behind(SEAT, voice_rect())?;
    step("opening a fresh ChatGPT chat and fetching the company brief");
    b.navigate_seat(SEAT, HOME)?;
    // The brief (~4 s on kun) is fetched while the fresh chat loads.
    let (brief, ready) = tokio::join!(fetch_brief(dept, repo, lang), async {
        tokio::time::sleep(Duration::from_millis(600)).await;
        wait_ready(b, SEAT, &adapter, &seat.name).await
    });
    if let Err(e) = ready {
        step(&format!("ChatGPT page not ready: {e}"));
        return Err(e);
    }
    let message = opening_message(brief.as_deref(), dept, repo, lang);
    let brief_bytes = brief.as_ref().map_or(0, String::len);
    step(&format!("page ready; brief {} bytes; sending", brief.as_ref().map_or(0, String::len)));
    let before = eval_value(b, SEAT, status_script(&adapter)).await?;
    let baseline = before["answer"].as_str().unwrap_or_default().to_owned();
    let started = eval_value(b, SEAT, send_script(&adapter, &message)).await?;
    if started["started"] != true {
        let why = started["error"].as_str().unwrap_or("the page refused the briefing").to_owned();
        step(&format!("send refused: {why}"));
        return Err(WebError::Page(why));
    }
    state().seats.entry(SEAT.to_owned()).or_default().last_start = Some(Instant::now());
    let began = Instant::now();
    let mut last_log: Option<Instant> = None;
    loop {
        if began.elapsed() > BRIEF_REPLY_LIMIT {
            step("ChatGPT did not answer the briefing in 90 s");
            return Err(WebError::Page("ChatGPT did not answer the briefing".into()));
        }
        tokio::time::sleep(POLL_EVERY).await;
        let Ok(v) = eval_value(b, SEAT, status_script(&adapter)).await else { continue };
        let st = status_from(&v);
        let job = v["job"]["state"].as_str().unwrap_or("none").to_owned();
        let answer = v["answer"].as_str().unwrap_or_default();
        if last_log.is_none_or(|t| t.elapsed() >= Duration::from_secs(2)) {
            last_log = Some(Instant::now());
            step(&format!(
                "waiting for ChatGPT ({} s): send {job}, busy {}, answer {} chars",
                began.elapsed().as_secs(),
                st.busy,
                answer.chars().count()
            ));
        }
        if job == "fail" {
            let why = v["job"]["error"].as_str().unwrap_or("send failed").to_owned();
            step(&format!("send failed: {why}"));
            return Err(WebError::Page(why));
        }
        if let Some(limit) = st.limit {
            step("ChatGPT shows a limit");
            return Err(WebError::Page(format!("limit: {limit}")));
        }
        if st.needs_login {
            step("ChatGPT is signed out");
            return Err(WebError::Page("ChatGPT signed you out: open Brainstorm, ChatGPT, and sign in".into()));
        }
        if job == "sent" && !st.busy && !answer.trim().is_empty() && answer != baseline {
            break;
        }
    }
    step("ChatGPT is briefed; pressing its voice button");
    // The button comes back a moment after the reply settles: try for up to 8 s.
    let mut pressed = Value::Null;
    for _ in 0..16 {
        pressed = eval_value(b, SEAT, voice_js("start()")).await.unwrap_or(Value::Null);
        if pressed == Value::Bool(true) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    drop(guard);
    if pressed != Value::Bool(true) {
        step("voice button not found");
        return Err(WebError::Page("ChatGPT's voice button was not found".into()));
    }
    let briefed_ms = began_all.elapsed().as_millis();
    step("voice button pressed");
    // First use shows "Meet Voice" and "Choose your voice": cleared here (default voice). Live = the page's End button.
    let wait = Instant::now();
    while wait.elapsed() < LIVE_LIMIT {
        if let Ok(Value::String(done)) = eval_value(b, SEAT, voice_js("onboard()")).await {
            step(&format!("first-run dialog: pressed {done}"));
        }
        if let Ok(v) = eval_value(b, SEAT, voice_js("state()")).await {
            let st = parse_state(&v);
            if let Some(limit) = st.limit {
                step("ChatGPT shows a voice limit");
                return Err(WebError::Page(format!("limit: {limit}")));
            }
            if st.active {
                let live_ms = began_all.elapsed().as_millis();
                step(&format!("voice live: briefed {briefed_ms} ms, live {live_ms} ms, mic {}", st.mic));
                metric(&json!({ "engine": "chatgpt", "ok": true, "briefed_ms": briefed_ms, "live_ms": live_ms, "brief_bytes": brief_bytes }));
                return Ok(());
            }
        }
        tokio::time::sleep(Duration::from_millis(400)).await;
    }
    step("the voice call did not come up");
    Err(WebError::Page("ChatGPT's voice call did not start".into()))
}

/// The longest the call may take to come up after the press (first-run dialogs included).
const LIVE_LIMIT: Duration = Duration::from_secs(20);

/// One line per voice session in `~/.kun/machine/voice-metrics.jsonl` (timings and outcomes, never words): the numbers
/// the docs track (`scripts/voice-metrics.mjs` summarises them).
pub(super) fn metric(row: &Value) {
    let Ok(dir) = crate::pack::machine_dir() else { return };
    let mut row = row.clone();
    row["at"] = json!(unix_now());
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("voice-metrics.jsonl")) {
        let _ = writeln!(f, "{row}");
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
    let v = eval_value(b, SEAT, transcript_script(&adapter)).await;
    // The call is over: the seat goes back to sleep (hidden), so it costs nothing until the next call.
    let _ = b.hide_seat(SEAT);
    let all: Vec<VoiceTurn> = serde_json::from_value(v?["turns"].clone()).unwrap_or_default();
    Ok(voice_turns(&all))
}
