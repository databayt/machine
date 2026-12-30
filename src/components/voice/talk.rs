//! The real brain of a conversation: kun's `POST /api/machine/talk` (Haiku, server-sent events), and when that cannot answer
//! (no token, offline, an `error` event before any words) the 2B on this computer, if it is installed. With neither, the
//! reply is `none` plus one short error. The text of a turn is never logged.

use std::{
    sync::{OnceLock, atomic::Ordering},
    time::Duration,
};

use serde_json::{Value, json};

use super::{
    converse::io::{Brain, BrainEvent, BrainRequest, NowNote},
    turnlog::KunTiming,
    types::ReplySource,
};
use crate::network::api::HttpApi;

#[path = "talk_why.rs"]
mod why;
use why::{Why, failure_text, should_retry};
#[path = "talk_read.rs"]
mod read;
use read::{Reader, Step};
#[path = "talk_timing.rs"]
mod timing;
#[path = "talk_wake.rs"]
mod wake;
pub(super) use wake::keep as keep_awake;

pub(super) const PATH: &str = "/api/machine/talk";
/// The longest one streamed reply may take.
const LIMIT: Duration = Duration::from_secs(30);
/// The wait before the one retry of a turn that failed on the road or the server.
const RETRY_AFTER: Duration = Duration::from_millis(200);

/// One client for every turn, so its connection to kun stays open between turns: a new client paid a TLS handshake
/// (about 150 ms) before each reply (machine#197). Built on the first turn; a failed build is tried again next turn.
static API: OnceLock<HttpApi> = OnceLock::new();

fn api() -> Result<&'static HttpApi, Why> {
    if let Some(api) = API.get() {
        return Ok(api);
    }
    let built = HttpApi::from_process().map_err(|e| Why::from_api(&e))?;
    Ok(API.get_or_init(|| built))
}

/// Opens the connection to kun and has it build the company brief for this person, department, repo and language
/// when a conversation starts (kun#449), so the first turn pays for neither a TLS handshake nor a brief. With no
/// language yet, both are built. Fire and forget: a failure only means it was not warmed.
pub(super) fn warm(lang: Option<&str>, place: [Option<&str>; 4], now: &NowNote) {
    if place[0] == Some("video") {
        build_now(now.clone());
    }
    let [dept, repo, sub, block] = place.map(|p| p.map(str::to_owned));
    let langs: Vec<&'static str> = match lang {
        Some("ar") => vec!["ar"],
        Some("en") => vec!["en"],
        _ => vec!["ar", "en"],
    };
    tauri::async_runtime::spawn(async move {
        let Ok(api) = api() else { return };
        for lang in langs {
            let t = std::time::Instant::now();
            let body = with_place(json!({ "lang": lang }), [&dept, &repo, &sub, &block]).to_string();
            let ok = crate::network::api::Api::post(api, "/api/machine/talk/warm", body).await.is_ok();
            tracing::debug!("talk: warmed the {lang} brief in {} ms (ok: {ok})", t.elapsed().as_millis());
        }
    });
}

/// In the Video department: builds the `now` note from the local ledger, once, in the background (kun#449). A Mac with no
/// ledger, no kun checkout or no films builds nothing, and the turns then carry none.
fn build_now(now: NowNote) {
    tauri::async_runtime::spawn(async move {
        let t = std::time::Instant::now();
        if let Some(note) = crate::production::now_note().await {
            tracing::debug!("talk: the video note is ready ({} bytes, {} ms)", note.len(), t.elapsed().as_millis());
            now.set(note);
        } else {
            tracing::debug!("talk: no video note on this computer");
        }
    });
}

/// One server-sent event of the contract.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Wire {
    Delta(String),
    Handoff { dept: String, text: String },
    Computer,
    Done,
    Error(String),
    /// Where the server spent the time (measurement only).
    Timing(KunTiming),
}

/// A `data: {...}` line; anything else (comments, `event:` lines, an unknown type) is nothing.
#[must_use]
pub(super) fn parse_line(line: &str) -> Option<Wire> {
    let json = line.trim_end_matches('\r').strip_prefix("data:")?.trim();
    let v: Value = serde_json::from_str(json).ok()?;
    let text = |k: &str| v[k].as_str().map(str::to_owned);
    match v["type"].as_str()? {
        "delta" => text("text").map(Wire::Delta),
        "handoff" => Some(Wire::Handoff { dept: text("dept")?, text: text("text")? }),
        "computer" => Some(Wire::Computer),
        "timing" => timing::parse(&v).map(Wire::Timing),
        "done" => Some(Wire::Done),
        "error" => Some(Wire::Error(text("reason").unwrap_or_default())),
        _ => None,
    }
}

/// Splits a byte stream into lines, holding a partial line (or half a UTF-8 character) until it is complete.
#[derive(Debug, Default)]
pub(super) struct Lines(Vec<u8>);

impl Lines {
    pub(super) fn push(&mut self, bytes: &[u8]) -> Vec<String> {
        self.0.extend_from_slice(bytes);
        let mut out = Vec::new();
        while let Some(at) = self.0.iter().position(|b| *b == b'\n') {
            let line: Vec<u8> = self.0.drain(..=at).collect();
            out.push(String::from_utf8_lossy(&line[..at]).into_owned());
        }
        out
    }
}

/// `body` with the place fields (dept, repo, sub, block) that are set. An unset one is left out: kun refuses `null` (machine#216).
fn with_place(mut body: Value, place: [&Option<String>; 4]) -> Value {
    if let Some(map) = body.as_object_mut() {
        for (key, value) in ["dept", "repo", "sub", "block"].into_iter().zip(place) {
            if let Some(v) = value {
                map.insert(key.to_owned(), json!(v));
            }
        }
    }
    body
}

/// The request body of the contract.
#[must_use]
pub(super) fn request_body(req: &BrainRequest) -> String {
    let history: Vec<Value> = req.history.iter().map(|t| json!({ "role": t.role, "text": t.text })).collect();
    let mut body = with_place(json!({ "text": req.text, "lang": req.lang, "history": history }), [&req.dept, &req.repo, &req.sub, &req.block]);
    // Only when the ledger note was ready; without it the body is the same as it always was.
    if let Some(now) = req.now.as_deref().filter(|n| !n.is_empty()) {
        body["now"] = json!(now);
    }
    // The screen and the time ride every turn; the chat only when the rule let it into the snapshot. Unset: left out.
    if let Some(screen) = &req.screen {
        body["screen"] = json!(screen);
    }
    if let Some(time) = &req.time {
        body["time"] = json!(time);
    }
    if !req.chat.is_empty() {
        body["chat"] = req.chat.iter().map(|t| json!({ "role": t.role, "text": t.text })).collect();
    }
    if req.computer {
        body["computer"] = json!(true);
    }
    body.to_string()
}

/// The same spoken-style instruction the server uses, for the 2B.
#[must_use]
pub(super) fn local_messages(req: &BrainRequest) -> Vec<Value> {
    let language = if req.lang == "ar" { "Arabic" } else { "English" };
    let system = format!("You are Kun, a voice assistant, speaking aloud. Answer in {language}, in one to three short sentences of plain speech: no markdown, no lists, no emoji, no code.");
    let mut messages = vec![json!({ "role": "system", "content": system })];
    messages.extend(req.history.iter().map(|t| json!({ "role": if t.role == "assistant" { "assistant" } else { "user" }, "content": t.text })));
    messages.push(json!({ "role": "user", "content": req.text }));
    messages
}

pub(super) struct TalkBrain;

impl Brain for TalkBrain {
    fn run(&self, req: &BrainRequest, emit: &mut dyn FnMut(BrainEvent)) {
        tauri::async_runtime::block_on(async {
            if let Err(why) = remote(req, emit).await {
                tracing::debug!("talk: the server cannot answer ({}); trying the 2B", why.code());
                local(req, why, emit).await;
            }
        });
    }
}

/// The server's stream, asked a second time after 200 ms when the first failed quickly on the road or the server and
/// nothing was said. `Err` means nothing was said and the 2B may try; it carries why the last attempt failed.
async fn remote(req: &BrainRequest, emit: &mut dyn FnMut(BrainEvent)) -> Result<(), Why> {
    let asked = std::time::Instant::now();
    let first = match once(req, emit).await {
        Err(why) if should_retry(why, req.cancel.load(Ordering::Acquire), asked.elapsed()) => why,
        other => return other,
    };
    tracing::debug!("talk: the first try failed ({}); once more", first.code());
    tokio::time::sleep(RETRY_AFTER).await;
    once(req, emit).await
}

/// One try at the server's stream.
async fn once(req: &BrainRequest, emit: &mut dyn FnMut(BrainEvent)) -> Result<(), Why> {
    let sent = std::time::Instant::now();
    let mut res = api()?.post_stream(PATH, request_body(req), LIMIT).await.map_err(|e| Why::from_api(&e))?;
    // The server sends its headers with its first event, so this is the whole server path: auth, budget, model.
    tracing::debug!("talk: first answer from kun after {} ms", sent.elapsed().as_millis());
    let mut reader = Reader::new(&req.lang);
    loop {
        if req.cancel.load(Ordering::Acquire) {
            return Ok(());
        }
        // A short wait, so a cancel is noticed while the server is quiet.
        match tokio::time::timeout(Duration::from_millis(50), res.chunk()).await {
            Err(_) => {}
            Ok(Ok(Some(bytes))) => match reader.push(&bytes, emit) {
                Step::More => {}
                Step::Finished => return Ok(()),
                Step::Failed(why) => return Err(why),
            },
            Ok(Ok(None)) => break,
            // The road broke: before any words that is a failed turn, after them the words stand.
            Ok(Err(_)) if reader.spoke() => break,
            Ok(Err(_)) => return Err(Why::Offline),
        }
    }
    reader.end(emit)
}

/// The 2B, when the server could not answer for `why`; if it cannot either, the person is told `why`.
async fn local(req: &BrainRequest, why: Why, emit: &mut dyn FnMut(BrainEvent)) {
    if req.cancel.load(Ordering::Acquire) {
        return;
    }
    match crate::ondevice::local_chat(&local_messages(req)).await {
        Ok(text) => {
            emit(BrainEvent::Delta(text));
            emit(BrainEvent::Done(ReplySource::Local));
        }
        Err(local_why) => {
            tracing::debug!("talk: the 2B cannot answer ({local_why})");
            emit(BrainEvent::Error { code: why.code(), msg: failure_text(&req.lang, why) });
            emit(BrainEvent::Done(ReplySource::None));
        }
    }
}

#[cfg(test)]
#[path = "talk_test.rs"]
mod tests;
#[cfg(test)]
#[path = "talk_trial_test.rs"]
mod trial_tests;
