//! `ondevice::serve` — the 2B's server and the two calls made to it.
//!
//! `llama-server` runs as a supervised child on the loopback port of its own, started on the first call and stopped with
//! the app (the supervisor's `stop_all`). It is not a `Brain`: those run whole agent sessions. One slot, 8192 of context,
//! no web page, and it sleeps (frees its memory) after two idle minutes; waking costs about two seconds.
//!
//! Whatever answers on the port is not trusted: before any text is sent, `/props` must say that it is our alias and our
//! model file. If something else is there, the source is unavailable (`port_busy`) and nothing is sent to it.

use std::{
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

use serde_json::{Value, json};
use tokio::sync::Mutex as AsyncMutex;

use super::prompt::{check_decision, decide_messages, decide_schema};
use crate::{
    brain::supervise::{SUPERVISOR, Spec, Supervisor, port_open},
    front::{DEPARTMENTS, Reply, TEXT_MAX},
    gate::redact::redact,
};

/// Loopback, and not a port another feature uses (3000 dev, 8082 and 20128 the free-model proxies, 8091/8092 kun's bench).
pub const PORT: u16 = 18391;
/// The name the model answers to, and the key of the supervised child.
pub const ALIAS: &str = "kun-front-2b";
pub const CHILD: &str = "local-front";
pub const CTX: u32 = 8192;
pub const IDLE_SLEEP_SECS: u32 = 120;
/// The longest one call may take, start included (20 s; kun's bench allowed 60).
pub const LIMIT: Duration = Duration::from_secs(20);
/// How long the model gets to load before the call that started it gives up (it keeps loading for the next call).
const START_WAIT: Duration = Duration::from_secs(90);
/// The thinking budget, in tokens: the setting behind the measured 78/88 (`--think 400`, form mode).
pub const THINK_DECIDE: u32 = 400;
const MAX_DECIDE: u32 = 260;

/// One call at a time: the model has one slot and a second call only makes both wait.
static CALL: AsyncMutex<()> = AsyncMutex::const_new(());

/// Where the pieces are, for one server.
#[derive(Debug, Clone)]
pub struct Ctx {
    pub port: u16,
    pub binary: PathBuf,
    pub model: PathBuf,
    pub log: PathBuf,
}

/// `llama-server`'s arguments. Loopback only; the same flags the bench ran, plus the alias and the idle sleep.
#[must_use]
pub fn args(model: &Path, port: u16) -> Vec<String> {
    let model = model.display().to_string();
    let (port, ctx, sleep) = (port.to_string(), CTX.to_string(), IDLE_SLEEP_SECS.to_string());
    ["-m", &model, "--host", "127.0.0.1", "--port", &port, "-c", &ctx, "-np", "1", "--jinja", "--no-webui", "--alias", ALIAS, "--sleep-idle-seconds", &sleep].map(str::to_owned).to_vec()
}

#[must_use]
pub fn spec(ctx: &Ctx) -> Spec {
    let dir = ctx.binary.parent().map(Path::to_path_buf);
    Spec {
        name: CHILD.into(),
        program: ctx.binary.clone(),
        args: args(&ctx.model, ctx.port),
        cwd: dir.clone(),
        // Linux builds find their libraries beside the binary; harmless elsewhere.
        env: dir.map(|d| vec![("LD_LIBRARY_PATH".to_owned(), d.display().to_string())]).unwrap_or_default(),
        log: ctx.log.clone(),
        port: ctx.port,
        health_path: Some("/health".into()),
    }
}

/// Who is on the port.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Who {
    Nobody,
    /// Our alias, our model file, one slot.
    Ours,
    Stranger,
}

fn client(limit: Duration) -> Option<reqwest::Client> {
    // No proxy, no redirects: the address is the loopback and nothing else.
    reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none()).timeout(limit).build().ok()
}

/// Whether a `/props` answer is our server's.
#[must_use]
pub fn ours(props: &Value, model: &Path) -> bool {
    props["model_alias"].as_str() == Some(ALIAS) && props["model_path"].as_str().is_some_and(|p| Path::new(p) == model) && props["total_slots"].as_u64() == Some(1) && props["default_generation_settings"]["n_ctx"].as_u64() == Some(u64::from(CTX))
}

/// Asks the port who it is. Only `GET /props` is sent: no text goes to a port before this says `Ours`.
pub async fn who(port: u16, model: &Path) -> Who {
    if !port_open(port, Duration::from_millis(400)) {
        return Who::Nobody;
    }
    let Some(c) = client(Duration::from_secs(3)) else { return Who::Stranger };
    let Ok(resp) = c.get(format!("http://127.0.0.1:{port}/props")).send().await else { return Who::Stranger };
    match resp.json::<Value>().await {
        Ok(v) if ours(&v, model) => Who::Ours,
        _ => Who::Stranger,
    }
}

/// Makes the server ready: starts it when nobody is there, adopts an earlier one of ours, and refuses a stranger.
///
/// # Errors
/// `port_busy` (something else is there, or answered as not ours after the start) or `start_failed`.
pub async fn ensure(sup: &'static Supervisor, ctx: &Ctx) -> Result<(), &'static str> {
    if !sup.owns(CHILD) && who(ctx.port, &ctx.model).await == Who::Stranger {
        return Err("port_busy");
    }
    let s = spec(ctx);
    let started = tokio::task::spawn_blocking(move || sup.ensure(&s, START_WAIT)).await;
    if !matches!(started, Ok(Ok(_))) {
        return Err("start_failed");
    }
    // Whatever was adopted or started, it must say who it is before it is sent a word.
    if who(ctx.port, &ctx.model).await == Who::Ours {
        Ok(())
    } else {
        sup.stop(CHILD);
        Err("port_busy")
    }
}

/// The request kun's `complete()` sends: the sampling the 2B's card recommends (`temperature 1, top_p 0.95, min_p 0`), the
/// fixed seed, the reply held to the schema by the server, and the thinking budget on top of the answer's tokens.
#[must_use]
pub fn request_body(messages: &[Value], schema: &Value, max_tokens: u32, think: u32) -> Value {
    let mut b = json!({
        "messages": messages,
        "temperature": 1,
        "seed": 7,
        "top_p": 0.95,
        "min_p": 0,
        "max_tokens": max_tokens + think,
        "stream": false,
        "chat_template_kwargs": { "enable_thinking": think > 0 },
        "response_format": { "type": "json_schema", "json_schema": { "name": "reply", "strict": true, "schema": schema } },
    });
    if think > 0 {
        b["thinking_budget_tokens"] = json!(think);
    }
    b
}

/// One completion: the model's JSON object. Only ever to the loopback address.
async fn complete(port: u16, body: &Value, limit: Duration) -> Result<Value, &'static str> {
    let c = client(limit).ok_or("error")?;
    let resp = c.post(format!("http://127.0.0.1:{port}/v1/chat/completions")).json(body).send().await.map_err(|e| if e.is_timeout() { "timeout" } else { "unreachable" })?;
    if !resp.status().is_success() {
        return Err("status");
    }
    let v: Value = resp.json().await.map_err(|e| if e.is_timeout() { "timeout" } else { "bad_json" })?;
    let choice = &v["choices"][0];
    if choice["finish_reason"].as_str() == Some("length") {
        return Err("cut_off");
    }
    serde_json::from_str(choice["message"]["content"].as_str().ok_or("bad_json")?).map_err(|_| "bad_json")
}

fn utf16(s: &str) -> usize {
    s.encode_utf16().count()
}

fn ms(since: Instant) -> u64 {
    u64::try_from(since.elapsed().as_millis()).unwrap_or(u64::MAX)
}

/// The one front-layer job on the 2B (`decide`), in the reply shapes of `front::call_with`. Never errors: a reason says why it could not
/// help. The 20 s limit covers the start of the server and the call; the wait for another call is part of it.
pub async fn ask(sup: &'static Supervisor, ctx: &Ctx, op: &str, text: &str, dept: Option<&str>, limit: Duration) -> Reply {
    if op != "decide" {
        return Reply::fail("bad_request", 0);
    }
    let text = text.trim();
    if text.is_empty() {
        return Reply::fail("bad_request", 0);
    }
    // The same care as the server's route, though this text goes nowhere: a secret does not reach a prompt, or a log.
    let (text, _) = redact(text);
    if utf16(&text) > TEXT_MAX {
        return Reply::fail("too_long", 0);
    }
    let dept = dept.filter(|d| DEPARTMENTS.contains(d));
    let started = Instant::now();
    let work = async {
        let _one_at_a_time = CALL.lock().await;
        ensure(sup, ctx).await?;
        let v = complete(ctx.port, &request_body(&decide_messages(&text, dept), &decide_schema(dept), MAX_DECIDE, THINK_DECIDE), limit).await?;
        let reply = check_decision(&v, dept).map(|decision| Reply::Decide { ok: true, op: "decide", decision, ms: ms(started) });
        reply.ok_or("bad_reply")
    };
    match tokio::time::timeout(limit, work).await {
        Err(_) => Reply::fail("timeout", ms(started)),
        Ok(Err(why)) => Reply::fail(why, ms(started)),
        Ok(Ok(reply)) => reply,
    }
}

/// The app-wide supervisor, for callers that do not hold one.
#[must_use]
pub fn supervisor() -> &'static Supervisor {
    &SUPERVISOR
}

#[cfg(test)]
#[path = "serve_test.rs"]
mod tests;
