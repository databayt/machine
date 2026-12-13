//! Live voice on the ChatGPT seat (machine#192): the seat's own voice mode, driven hidden, on the owner's single
//! ChatGPT account (no pooling). Before voice starts, the conversation's first message is kun's company brief
//! (`POST /api/machine/voice/brief`, kun#444), so ChatGPT answers as the company brain. The adapter (`chatgpt.js`,
//! `window.__kunWeb.voice`) holds every page detail; this file only sequences it: brief → fresh chat → voice.

use std::{
    fmt::Write as _,
    io::Write as _,
    sync::Mutex,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::{
    ask::wait_ready,
    backend::Backend,
    config::{POLL_EVERY, THREAD_GAP},
    eval::{ensure, eval_value},
    queries::{adapters_dir, find_seat, read_adapter},
    scripts::{send_script, status_from, status_script, transcript_script},
    state::{SeatGuard, backend, state},
    types::WebError,
};

pub(super) const SEAT: &str = "chatgpt";
const HOME: &str = "https://chatgpt.com/";
const BRIEF_PATH: &str = "/api/machine/voice/brief";
/// The longest ChatGPT may take to answer the briefing with its one word.
const BRIEF_REPLY_LIMIT: Duration = Duration::from_secs(90);

/// Where the voice seat lives while a call runs: full size inside the window, underneath the app's page (see
/// `place_seat_behind`), so ChatGPT lays out and renders as normal. `KUN_VOICE_RECT="x y w h"` overrides it (tests).
fn voice_rect() -> super::types::Rect {
    let n: Vec<f64> = std::env::var("KUN_VOICE_RECT").unwrap_or_default().split_whitespace().filter_map(|s| s.parse().ok()).collect();
    match n.as_slice() {
        [x, y, w, h] => super::types::Rect { x: *x, y: *y, width: *w, height: *h },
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

fn unix_now() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    format!("{secs}")
}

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
                text = rest.trim().to_owned();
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
fn voice_js(call: &str) -> String {
    format!("(function(){{try{{var w=window.__kunWeb;if(!w||!w.voice)return JSON.stringify(null);return JSON.stringify(w.voice.{call});}}catch(e){{return JSON.stringify({{error:String(e&&e.message||e)}});}}}})()")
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
    let sent = eval_value(b, SEAT, send_script(&adapter, &message)).await?;
    if sent["started"] != true {
        let why = sent["error"].as_str().unwrap_or("the page refused the briefing").to_owned();
        step(&format!("send refused: {why}"));
        return Err(WebError::Page(why));
    }
    state().seats.entry(SEAT.to_owned()).or_default().last_start = Some(Instant::now());
    let began = Instant::now();
    let mut last_log = Instant::now() - Duration::from_secs(10);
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
        if last_log.elapsed() >= Duration::from_secs(2) {
            last_log = Instant::now();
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

/// One start at a time: a second press while the seat is being briefed is refused, not raced.
static STARTING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
pub(super) async fn web_voice_start(dept: Option<String>, repo: Option<String>, lang: String, private: Option<bool>) -> Result<(), WebError> {
    use std::sync::atomic::Ordering;
    // The call sends the person's speech to ChatGPT: a department that works on private data gets none, nor does a
    // chat that holds client data, like every web seat.
    crate::voice::ensure_live(dept.as_deref(), private == Some(true)).await.map_err(|e| WebError::Page(e.to_string()))?;
    let lang = if lang == "en" { "en" } else { "ar" };
    if STARTING.swap(true, Ordering::AcqRel) {
        return Err(WebError::Busy(SEAT.into()));
    }
    let t0 = Instant::now();
    let out = match backend() {
        Ok(b) => start(b.as_ref(), dept.as_deref(), repo.as_deref(), lang).await,
        Err(e) => Err(e),
    };
    STARTING.store(false, Ordering::Release);
    if let Err(e) = &out {
        metric(&json!({ "engine": "chatgpt", "ok": false, "reason": failure_kind(&e.to_string()), "ms": t0.elapsed().as_millis() }));
    }
    out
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

#[tauri::command]
pub(super) async fn web_voice_progress() -> String {
    PROGRESS.lock().map(|p| p.clone()).unwrap_or_default()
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

/// `window.__kunWeb.diag()` on the seat (counts and flags only), or `null`.
fn diag_js() -> String {
    "(function(){try{var w=window.__kunWeb;if(!w||!w.diag)return JSON.stringify(null);return JSON.stringify(w.diag());}catch(e){return JSON.stringify({error:String(e&&e.message||e)});}})()".to_owned()
}

/// The seat's diagnostic snapshot as one compact JSON line ("none" when the seat is not open).
pub(super) async fn diag_line(b: &dyn Backend) -> String {
    let (win, min) = b.main_window(false);
    if !b.seat_exists(SEAT) {
        return format!("none win={win} min={min}");
    }
    match eval_value(b, SEAT, diag_js()).await {
        Ok(v) => format!("{v} win={win} min={min}"),
        Err(e) => format!("error: {e} win={win} min={min}"),
    }
}

/// A local test hook, reached through the door (`~/.kun/machine/door`, owner-only files) with a prompt that starts
/// `kun-probe:`. It lets the start / state / end sequence be run and measured from the shell, without a button.
/// Commands: `diag`, `start <lang> [dept] [repo]`, `state`, `end`, `place x y w h`, `hide`, `close`.
pub async fn probe(cmd: &str) -> String {
    let b = match backend() {
        Ok(b) => b,
        Err(e) => return format!("error: {e}"),
    };
    let b = b.as_ref();
    let mut parts = cmd.split_whitespace();
    let verb = parts.next().unwrap_or_default();
    let rest: Vec<&str> = parts.collect();
    let t0 = Instant::now();
    let out = match verb {
        "diag" => diag_line(b).await,
        "start" => {
            let lang = if rest.first() == Some(&"en") { "en" } else { "ar" };
            let dept = rest.get(1).copied().filter(|s| *s != "-");
            let repo = rest.get(2).copied().filter(|s| *s != "-");
            match start(b, dept, repo, lang).await {
                Ok(()) => format!("ok {}", diag_line(b).await),
                Err(e) => {
                    metric(&json!({ "engine": "chatgpt", "ok": false, "reason": failure_kind(&e.to_string()), "probe": true }));
                    format!("error: {e} {}", diag_line(b).await)
                }
            }
        }
        "state" => match state_of(b).await {
            Ok(s) => serde_json::to_string(&s).unwrap_or_default(),
            Err(e) => format!("error: {e}"),
        },
        "end" => match end(b).await {
            Ok(turns) => json!({ "turns": turns.len(), "chars": turns.iter().map(|t| t.text.chars().count()).sum::<usize>() }).to_string(),
            Err(e) => format!("error: {e}"),
        },
        "place" => {
            let n: Vec<f64> = rest.iter().filter_map(|s| s.parse().ok()).collect();
            if n.len() == 4 {
                let r = super::types::Rect { x: n[0], y: n[1], width: n[2], height: n[3] };
                match b.place_seat(SEAT, r, false) {
                    Ok(()) => diag_line(b).await,
                    Err(e) => format!("error: {e}"),
                }
            } else {
                "error: place x y w h".into()
            }
        }
        "status" => {
            let dir = adapters_dir(&crate::engine::kun_dir());
            let adapter = read_adapter(&dir, SEAT).unwrap_or_default();
            match eval_value(b, SEAT, status_script(&adapter)).await {
                Ok(v) => json!({ "ready": v["ready"], "busy": v["busy"], "job": v["job"], "answer": v["answer"].as_str().map_or(0, |a| a.chars().count()), "limit": v["limit"], "login": v["needsLogin"], "error": v["error"] }).to_string(),
                Err(e) => format!("error: {e}"),
            }
        }
        // Debug builds only: run a script in the seat and return its JSON (timing experiments).
        #[cfg(debug_assertions)]
        "js" => {
            let code = cmd.trim_start_matches("js").trim();
            match eval_value(b, SEAT, format!("(function(){{try{{return JSON.stringify((function(){{{code}}})());}}catch(e){{return JSON.stringify({{error:String(e)}});}}}})()")).await {
                Ok(v) => v.to_string(),
                Err(e) => format!("error: {e}"),
            }
        }
        "open" => {
            let opened = ensure(b, SEAT, None).and_then(|()| b.place_seat_behind(SEAT, voice_rect())).and_then(|()| b.navigate_seat(SEAT, HOME));
            match opened {
                Ok(()) => {
                    tokio::time::sleep(Duration::from_secs(6)).await;
                    diag_line(b).await
                }
                Err(e) => format!("error: {e}"),
            }
        }
        // Loads the adapter file again into the open page (no reload) and reports what it reads: tests a selector fix.
        "readapt" => {
            let dir = adapters_dir(&crate::engine::kun_dir());
            let adapter = read_adapter(&dir, SEAT).unwrap_or_default();
            let js = format!("(function(){{try{{window.__kunWeb=undefined;\n{adapter}\n;var w=window.__kunWeb,t=w.transcript();return JSON.stringify({{turns:t.length,roles:t.map(function(x){{return x.role}}).join(','),chars:t.map(function(x){{return x.text.length}}).join(','),last:w.lastAnswer().slice(0,80),busy:w.busy(),ready:w.ready(),login:w.needsLogin()}});}}catch(e){{return JSON.stringify({{error:String(e)}});}}}})()");
            match eval_value(b, SEAT, js).await {
                Ok(v) => v.to_string(),
                Err(e) => format!("error: {e}"),
            }
        }
        "showwin" => {
            let (win, min) = b.main_window(true);
            format!("win={win} min={min}")
        }
        "behind" => b.place_seat_behind(SEAT, voice_rect()).map_or_else(|e| format!("error: {e}"), |()| "behind".into()),
        "hide" => b.hide_seat(SEAT).map_or_else(|e| format!("error: {e}"), |()| "hidden".into()),
        "close" => {
            b.close_seat(SEAT);
            "closed".into()
        }
        _ => "error: unknown probe".into(),
    };
    format!("{out} ({} ms)", t0.elapsed().as_millis())
}
