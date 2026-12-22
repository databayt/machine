//! front — the app's end of kun's chat front layer (`POST /api/machine/front`, Claude Haiku on the company key).
//!
//! One command, `front_call`: a new chat's first message goes out (redacted, with the machine token) and a placement,
//! a split, a rewrite or an intent lane comes back. It never fails the caller: no token, offline, a timeout, bad JSON, any non-200
//! answer or a reply outside the known lists all come back as `{ ok: false, reason }`, and the chat sends the message
//! on exactly as it did before this layer existed. The text and the reply are never logged.
//!
//! The server owns the model, the prompts and the department list. Machine only re-checks what it is handed
//! (a department in the eight, a route in the three, steps that fit the planner) before the page may act on it.
//! The 2B on this computer is the second source (`ondevice/`), behind the same seam on the page: `front/flow.ts`. This
//! command is Haiku only: `local` never reaches it. Under `haiku` the page asks the 2B itself when Haiku is not connected.

mod lane;
mod report;
pub mod stage;
mod talk;

pub use report::{REPORT_CLASSES, Report, report_of};

use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{Value, json};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

use crate::{
    gate::redact::redact,
    network::api::{Api, ApiError, HttpApi},
    settings::{self, FrontMode},
};

pub const ENDPOINT: &str = "/api/machine/front";
/// The longest the chat waits for one answer; the server's own limit is 20 s.
pub const LIMIT: Duration = Duration::from_secs(12);
/// `decide` and `brief` take at most this many characters (kun's `FRONT_TEXT_MAX`), `split` the smaller one. Counted in UTF-16 units, as the server counts.
pub const TEXT_MAX: usize = 6000;
pub const SPLIT_TEXT_MAX: usize = 4000;
/// The eight departments (kun's `DEPARTMENTS`, `src/lib/machine/contract.ts`).
pub const DEPARTMENTS: [&str; 8] = ["tech", "business", "sales", "marketing", "video", "image", "support", "rnd"];
const ROUTES: [&str; 3] = ["quick", "do", "plan"];
const KINDS: [&str; 4] = ["answer", "delegate", "split", "unsure"];
const LANES: [&str; 4] = ["lookup", "research", "build", "mechanical"];
/// kun's `FRONT_REASONS`: a reason the server names that is not here reads as `bad_reply`.
const SERVER_REASONS: [&str; 10] = ["off", "capped", "daily", "secret", "too_long", "timeout", "bad_reply", "model_error", "billing", "ledger"];
const MAX_STEPS: usize = 8;
const MAX_REPLY: usize = 4000;

/// What the page asks for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Request {
    pub op: String,
    pub text: String,
    pub dept: Option<String>,
    pub repo: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Decision {
    pub kind: String,
    pub dept: Option<String>,
    pub route: Option<String>,
    pub reply: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Step {
    pub title: String,
    pub dept: String,
    pub lane: String,
    pub depends_on: Vec<u32>,
    pub acceptance: String,
    pub repo: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Brief {
    pub task: String,
    pub details: Vec<String>,
    pub missing: Vec<String>,
}

/// The answer, in the shapes of `FrontResponse` (kun's contract) with a local reason on failure and the wait in `ms`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum Reply {
    Fail { ok: bool, reason: String, ms: u64 },
    Decide { ok: bool, op: &'static str, decision: Decision, ms: u64 },
    Split { ok: bool, op: &'static str, steps: Vec<Step>, ms: u64 },
    Brief { ok: bool, op: &'static str, brief: Brief, ms: u64 },
    Report { ok: bool, op: &'static str, report: Report, ms: u64 },
    Intent { ok: bool, op: &'static str, intent: String, ms: u64 },
}

impl Reply {
    pub(crate) fn fail(reason: &str, ms: u64) -> Self {
        Self::Fail { ok: false, reason: reason.to_owned(), ms }
    }

    /// Whether this is a usable answer.
    #[must_use]
    pub fn is_ok(&self) -> bool {
        !matches!(self, Self::Fail { .. })
    }
}

fn utf16(s: &str) -> usize {
    s.encode_utf16().count()
}

fn valid_repo(repo: &str) -> bool {
    (1..=100).contains(&repo.len()) && repo.chars().all(|c| c.is_ascii_alphanumeric() || "._/-".contains(c))
}

fn clip(s: &str, max: usize) -> String {
    s.trim().chars().take(max).collect()
}

fn text_of(v: &Value) -> Option<&str> {
    v.as_str().map(str::trim).filter(|s| !s.is_empty())
}

fn known_dept(v: &Value) -> Option<String> {
    v.as_str().filter(|d| DEPARTMENTS.contains(d)).map(str::to_owned)
}

// ---- reading the server's answer ------------------------------------------------------------------------------

/// A decision outside the lists is never handed on: an unknown department or route is dropped, a `delegate` with
/// no known department and an `answer` with no words become `unsure` (today's path).
fn decision_of(v: &Value) -> Option<Decision> {
    let kind = v["kind"].as_str().filter(|k| KINDS.contains(k))?;
    let dept = known_dept(&v["dept"]);
    let route = v["route"].as_str().filter(|r| ROUTES.contains(r)).map(str::to_owned);
    let reply = clip(v["reply"].as_str().unwrap_or(""), MAX_REPLY);
    let usable = match kind {
        "delegate" => dept.is_some(),
        "answer" => !reply.is_empty(),
        _ => true,
    };
    if !usable {
        return Some(Decision { kind: "unsure".into(), dept: None, route: None, reply: String::new() });
    }
    Some(Decision { kind: kind.to_owned(), dept, route, reply: if kind == "answer" { reply } else { String::new() } })
}

/// Steps that would not pass the planner's own checks are refused here, so the card falls back at once.
fn steps_of(v: &Value) -> Option<Vec<Step>> {
    let list = v.as_array().filter(|a| (1..=MAX_STEPS).contains(&a.len()))?;
    let n = list.len();
    list.iter()
        .enumerate()
        .map(|(i, s)| {
            let depends_on = s["depends_on"]
                .as_array()
                .map_or(Some(Vec::new()), |a| a.iter().map(|d| d.as_u64().and_then(|d| u32::try_from(d).ok())).collect::<Option<Vec<u32>>>())?;
            let at = u32::try_from(i + 1).ok()?;
            if depends_on.iter().any(|&d| d == 0 || d == at || usize::try_from(d).is_ok_and(|d| d > n)) {
                return None;
            }
            Some(Step {
                title: clip(text_of(&s["title"])?, 200),
                dept: known_dept(&s["dept"])?,
                lane: s["lane"].as_str().filter(|l| LANES.contains(l))?.to_owned(),
                depends_on,
                acceptance: clip(text_of(&s["acceptance"])?, 400),
                repo: s["repo"].as_str().filter(|r| valid_repo(r))?.to_owned(),
            })
        })
        .collect()
}

fn strings(v: &Value, count: usize) -> Vec<String> {
    v.as_array().map(|a| a.iter().filter_map(text_of).take(count).map(|s| clip(s, 500)).collect()).unwrap_or_default()
}

fn brief_of(v: &Value) -> Option<Brief> {
    Some(Brief { task: clip(text_of(&v["task"])?, 1000), details: strings(&v["details"], 12), missing: strings(&v["missing"], 8) })
}

/// The server's body as a reply, or why it cannot be used.
fn read(op: &str, body: &str, ms: u64) -> Reply {
    let Ok(v) = serde_json::from_str::<Value>(body) else { return Reply::fail("bad_json", ms) };
    match v["ok"].as_bool() {
        Some(false) => {
            let why = v["reason"].as_str().filter(|r| SERVER_REASONS.contains(r)).unwrap_or("bad_reply");
            return Reply::fail(why, ms);
        }
        Some(true) if v["op"].as_str() == Some(op) => {}
        _ => return Reply::fail("bad_reply", ms),
    }
    match op {
        "decide" => decision_of(&v["decision"]).map_or_else(|| Reply::fail("bad_reply", ms), |decision| Reply::Decide { ok: true, op: "decide", decision, ms }),
        "intent" => lane::intent_of(&v["intent"]).map_or_else(|| Reply::fail("bad_reply", ms), |intent| Reply::Intent { ok: true, op: "intent", intent, ms }),
        "report" => report_of(&v["report"]).map_or_else(|| Reply::fail("bad_reply", ms), |report| Reply::Report { ok: true, op: "report", report, ms }),
        "split" => steps_of(&v["steps"]).map_or_else(|| Reply::fail("bad_reply", ms), |steps| Reply::Split { ok: true, op: "split", steps, ms }),
        _ => brief_of(&v["brief"]).map_or_else(|| Reply::fail("bad_reply", ms), |brief| Reply::Brief { ok: true, op: "brief", brief, ms }),
    }
}

// ---- the call --------------------------------------------------------------------------------------------------

/// One front-layer call through `api`. Never errors: the reply says why it could not help. `mode` off makes no call at all.
pub async fn call_with(api: &impl Api, mode: FrontMode, req: &Request, limit: Duration) -> Reply {
    // Haiku is the cloud: only when the person chose it (alone, or beside this computer; `haiku` also falls back to the 2B on the page). `local` never reaches it.
    if !uses_haiku(mode) {
        return Reply::fail("setting", 0);
    }
    if !matches!(req.op.as_str(), "decide" | "split" | "brief" | "report" | "intent") {
        return Reply::fail("bad_request", 0);
    }
    let max = if req.op == "split" { SPLIT_TEXT_MAX } else { TEXT_MAX };
    let text = req.text.trim();
    if text.is_empty() {
        return Reply::fail("bad_request", 0);
    }
    // Secrets never leave this computer: the server sees the redacted words (and refuses text that still looks like one).
    let (text, _) = redact(text);
    if utf16(&text) > max {
        return Reply::fail("too_long", 0);
    }
    let mut body = json!({ "op": req.op, "text": text });
    if let Some(d) = req.dept.as_deref().filter(|d| DEPARTMENTS.contains(d)) {
        body["dept"] = json!(d);
    }
    if let Some(r) = req.repo.as_deref().filter(|r| valid_repo(r)) {
        body["repo"] = json!(r);
    }
    let started = Instant::now();
    let ms = || u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    match tokio::time::timeout(limit, api.post(ENDPOINT, body.to_string())).await {
        Err(_) | Ok(Err(ApiError::Timeout(_))) => Reply::fail("timeout", ms()),
        Ok(Ok(answer)) => read(&req.op, &answer, ms()),
        Ok(Err(ApiError::NoToken)) => Reply::fail("no_token", ms()),
        Ok(Err(ApiError::Transport(_))) => Reply::fail("offline", ms()),
        Ok(Err(ApiError::Status { .. })) => Reply::fail("status", ms()),
        Ok(Err(ApiError::Decode(_))) => Reply::fail("bad_json", ms()),
    }
}

/// Whether this setting lets a message go to Haiku.
#[must_use]
pub const fn uses_haiku(mode: FrontMode) -> bool {
    matches!(mode, FrontMode::Haiku | FrontMode::Both)
}

/// The saved front setting; a damaged settings file reads as the default.
fn mode() -> FrontMode {
    settings::load().map(|s| s.front).unwrap_or_default()
}

/// `front_call` — one job for the front layer on one first message.
#[tauri::command]
async fn front_call(op: String, text: String, dept: Option<String>, repo: Option<String>) -> Reply {
    let mode = mode();
    if !uses_haiku(mode) {
        return Reply::fail("setting", 0);
    }
    let Ok(api) = HttpApi::from_process() else { return Reply::fail("offline", 0) };
    call_with(&api, mode, &Request { op, text, dept, repo }, LIMIT).await
}

/// The steps the front layer would split `ask` into, as the planner's `--steps-file` takes them; `None` for any reason
/// they are not available (setting off, offline, a refusal): the caller then runs the planner as it always did.
pub(crate) async fn split_steps(api: &impl Api, mode: FrontMode, ask: &str, repo: Option<&str>) -> Option<Value> {
    let req = Request { op: "split".into(), text: ask.to_owned(), dept: None, repo: repo.map(str::to_owned) };
    match call_with(api, mode, &req, LIMIT).await {
        Reply::Split { steps, .. } => serde_json::to_value(steps).ok(),
        _ => None,
    }
}

/// The saved setting and the real transport, for callers inside the app.
pub(crate) fn live() -> Option<(HttpApi, FrontMode)> {
    let mode = mode();
    if uses_haiku(mode) { HttpApi::from_process().ok().map(|a| (a, mode)) } else { None }
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("front").invoke_handler(tauri::generate_handler![front_call, talk::front_talk]).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "stage_test.rs"]
mod stage_tests;
