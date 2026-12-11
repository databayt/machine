//! The app's side of a call: check the run token against the bus, then answer from the records. Reads only;
//! the one write, `session_send`, is an event the chat's queue picks up.

use std::{sync::Arc, time::Duration};

use serde_json::{Value, json};

use super::{
    config::{QUERY_MAX, SEND_MAX, WAIT_DEFAULT, WAIT_MAX},
    read,
    scan::{self, Dirs},
    tools::{LIST, READ, SEND, WAIT},
    types::{Peer, SendNotice},
};
use crate::{
    computer::{Content, ErrorCode, Fail, Response},
    door::bus::Bus,
};

pub(super) struct Gate {
    bus: Bus,
    dirs: Dirs,
    notify: Box<dyn Fn(SendNotice) + Send + Sync>,
    poll: Duration,
}

fn fail(code: ErrorCode, message: impl Into<String>) -> Response {
    Response { ok: false, content: Vec::new(), error: Some(Fail { code, message: message.into() }) }
}

fn text(v: &Value) -> Response {
    Response { ok: true, content: vec![Content::Text { text: v.to_string() }], error: None }
}

fn id_of(args: &Value) -> Result<&str, Response> {
    args["id"].as_str().filter(|s| scan::valid_id(s)).ok_or_else(|| fail(ErrorCode::BadArgs, "id is missing or not a session id"))
}

impl Gate {
    pub(super) fn new(bus: Bus, dirs: Dirs, notify: impl Fn(SendNotice) + Send + Sync + 'static, poll: Duration) -> Arc<Self> {
        Arc::new(Self { bus, dirs, notify: Box::new(notify), poll })
    }

    /// One tool call. The token is looked up in the bus's record of the runs Kun started; it is never echoed.
    pub(super) async fn call(&self, token: &str, tool: &str, args: &Value) -> Response {
        let Some((_info, gone)) = self.bus.caller(token) else {
            return fail(ErrorCode::UnknownCaller, "this run is not one Kun started (or it has ended); the session tools are only for runs started from Kun");
        };
        match tool {
            LIST => self.list(args).await,
            READ => self.read(args).await,
            SEND => self.send(args).await,
            WAIT => self.wait(args, gone).await,
            other => fail(ErrorCode::BadArgs, format!("unknown tool {}", other.chars().take(40).collect::<String>())),
        }
    }

    /// Runs blocking file work off the async threads.
    async fn blocking<T: Send + 'static>(&self, f: impl FnOnce(&Dirs) -> T + Send + 'static) -> Option<T> {
        let dirs = self.dirs.clone();
        tokio::task::spawn_blocking(move || f(&dirs)).await.ok()
    }

    async fn list(&self, args: &Value) -> Response {
        let query = args["query"].as_str().map(|q| q.chars().take(QUERY_MAX).collect::<String>());
        match self.blocking(move |d| scan::list(d, query.as_deref(), scan::now())).await {
            Some(peers) => text(&json!(peers)),
            None => fail(ErrorCode::Failed, "the session list could not be read"),
        }
    }

    async fn read(&self, args: &Value) -> Response {
        let id = match id_of(args) {
            Ok(id) => id.to_owned(),
            Err(r) => return r,
        };
        let budget = read::budget(args["budget_tokens"].as_u64());
        match self.blocking(move |d| read::read(d, &id, budget, scan::now())).await {
            Some(Ok(t)) => Response { ok: true, content: vec![Content::Text { text: t }], error: None },
            Some(Err(why)) => fail(ErrorCode::Failed, why),
            None => fail(ErrorCode::Failed, "the session could not be read"),
        }
    }

    async fn send(&self, args: &Value) -> Response {
        let id = match id_of(args) {
            Ok(id) => id.to_owned(),
            Err(r) => return r,
        };
        let body = args["text"].as_str().map(str::trim).unwrap_or_default().to_owned();
        if body.is_empty() || body.chars().count() > SEND_MAX || body.contains('\0') {
            return fail(ErrorCode::BadArgs, format!("text must be 1 to {SEND_MAX} characters"));
        }
        let to = id.clone();
        match self.blocking(move |d| scan::find(d, &to, scan::now())).await {
            Some(Ok((_, true))) => {
                (self.notify)(SendNotice { id, text: body });
                text(&json!({ "queued": true }))
            }
            Some(Ok((_, false))) => fail(ErrorCode::Failed, "that is a terminal session, not a Machine chat: only Machine chats take a message"),
            Some(Err(m)) => fail(ErrorCode::Failed, m.text()),
            None => fail(ErrorCode::Failed, "the session could not be looked up"),
        }
    }

    async fn wait(&self, args: &Value, mut gone: tokio::sync::watch::Receiver<()>) -> Response {
        let id = match id_of(args) {
            Ok(id) => id.to_owned(),
            Err(r) => return r,
        };
        let secs = args["timeout_s"].as_u64().unwrap_or(WAIT_DEFAULT).clamp(1, WAIT_MAX);
        let deadline = tokio::time::Instant::now() + Duration::from_secs(secs);
        loop {
            let to = id.clone();
            let peer: Option<Result<Peer, String>> = self.blocking(move |d| scan::find(d, &to, scan::now()).map(|(p, _)| p).map_err(|m| m.text().to_owned())).await;
            match peer {
                Some(Ok(p)) if !p.live => {
                    let to = id.clone();
                    let last = self.blocking(move |d| read::last_assistant(d, &to, read::budget(None), scan::now())).await;
                    return text(&json!({ "live": false, "last": last.and_then(Result::ok).unwrap_or_default() }));
                }
                Some(Ok(_)) => {}
                Some(Err(why)) => return fail(ErrorCode::Failed, why),
                None => return fail(ErrorCode::Failed, "the session could not be looked up"),
            }
            if tokio::time::Instant::now() + self.poll > deadline {
                return text(&json!({ "live": true, "timedOut": true }));
            }
            tokio::select! {
                () = tokio::time::sleep(self.poll) => {}
                _ = gone.changed() => return fail(ErrorCode::Failed, "the run that was waiting has ended"),
            }
        }
    }
}
