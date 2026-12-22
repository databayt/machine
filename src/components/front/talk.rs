//! front — one turn of the chat door (kun's `talk` operation, machine#311): the conversation so far goes out, and a short reply
//! comes back with the guessed goal, the facts and at most one question. Like `front_call` it never fails the caller: anything
//! that goes wrong is `{ ok: false, reason }`, and the chat sends the message on as it always did.

use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::{ENDPOINT, SERVER_REASONS, clip, known_dept, strings, uses_haiku, utf16};
use crate::{
    gate::redact::redact,
    network::api::{Api, ApiError, HttpApi},
    settings::{self, Settings},
};

/// The person is looking at the screen: past this the message goes to Claude, which starts at once.
const LIMIT: Duration = Duration::from_secs(4);
/// kun's `FRONT_TURNS_MAX`, `FRONT_TURN_TEXT_MAX`; a longer first message is a full request already.
const TURNS_MAX: usize = 12;
const TEXT_MAX: usize = 2000;
const NEXT: [&str; 4] = ["chat", "run", "ask", "ready"];

/// One thing said before the message: by the `person` or by `kun`.
#[derive(Debug, Clone, Deserialize, Serialize)]
pub(super) struct Said {
    who: String,
    text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(super) struct Talk {
    next: String,
    say: String,
    goal: String,
    dept: Option<String>,
    facts: Vec<String>,
    question: String,
    options: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub(super) enum Reply {
    Fail { ok: bool, reason: String, ms: u64 },
    Talk { ok: bool, talk: Talk, ms: u64 },
}

fn fail(reason: &str, ms: u64) -> Reply {
    Reply::Fail { ok: false, reason: reason.to_owned(), ms }
}

fn text(v: &Value, max: usize) -> String {
    clip(v.as_str().unwrap_or(""), max)
}

/// The server's turn, checked once more: words to show, a goal for work, and a question that can be answered with a press.
fn talk_of(v: &Value) -> Option<Talk> {
    let next = v["next"].as_str().filter(|n| NEXT.contains(n))?;
    let talk = Talk {
        next: next.to_owned(),
        say: text(&v["say"], 700),
        goal: text(&v["goal"], 400),
        dept: known_dept(&v["dept"]),
        facts: strings(&v["facts"], 12),
        question: text(&v["question"], 400),
        options: strings(&v["options"], 4),
    };
    let whole = !talk.say.is_empty() && (next == "chat" || !talk.goal.is_empty()) && (next != "ask" || !talk.question.is_empty());
    whole.then_some(talk)
}

fn read(body: &str, ms: u64) -> Reply {
    let Ok(v) = serde_json::from_str::<Value>(body) else { return fail("bad_json", ms) };
    if v["ok"].as_bool() == Some(false) {
        return fail(v["reason"].as_str().filter(|r| SERVER_REASONS.contains(r)).unwrap_or("bad_reply"), ms);
    }
    match talk_of(&v["talk"]).filter(|_| v["op"].as_str() == Some("talk")) {
        Some(talk) => Reply::Talk { ok: true, talk, ms },
        None => fail("bad_reply", ms),
    }
}

/// Whether the door may talk: its own switch, and a front setting that lets a message go to Haiku.
fn open(s: &Settings) -> bool {
    s.door && uses_haiku(s.front)
}

pub(super) async fn talk_with(api: &impl Api, on: bool, words: &str, turns: &[Said], asked: u32, limit: Duration) -> Reply {
    if !on {
        return fail("setting", 0);
    }
    // Every word that leaves is redacted, the earlier turns too.
    let clean = |t: &str| redact(t.trim()).0;
    let words = clean(words);
    if words.is_empty() {
        return fail("bad_request", 0);
    }
    if utf16(&words) > TEXT_MAX {
        return fail("too_long", 0);
    }
    let from = turns.len().saturating_sub(TURNS_MAX);
    let turns: Vec<Value> = turns[from..]
        .iter()
        .filter(|t| matches!(t.who.as_str(), "person" | "kun") && !t.text.trim().is_empty())
        .map(|t| json!({ "who": t.who, "text": clip(&clean(&t.text), TEXT_MAX / 2) }))
        .collect();
    let body = json!({ "op": "talk", "text": words, "turns": turns, "asked": asked.min(20) });
    let started = Instant::now();
    let ms = || u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    match tokio::time::timeout(limit, api.post(ENDPOINT, body.to_string())).await {
        Err(_) | Ok(Err(ApiError::Timeout(_))) => fail("timeout", ms()),
        Ok(Ok(answer)) => read(&answer, ms()),
        Ok(Err(ApiError::NoToken)) => fail("no_token", ms()),
        Ok(Err(ApiError::Transport(_))) => fail("offline", ms()),
        Ok(Err(ApiError::Status { .. })) => fail("status", ms()),
        Ok(Err(ApiError::Decode(_))) => fail("bad_json", ms()),
    }
}

/// `front_talk` — one turn of the chat door.
#[tauri::command]
pub(super) async fn front_talk(text: String, turns: Vec<Said>, asked: u32) -> Reply {
    let on = settings::load().is_ok_and(|s| open(&s));
    if !on {
        return fail("setting", 0);
    }
    let Ok(api) = HttpApi::from_process() else { return fail("offline", 0) };
    talk_with(&api, on, &text, &turns, asked, LIMIT).await
}

#[cfg(test)]
#[path = "talk_test.rs"]
mod tests;
