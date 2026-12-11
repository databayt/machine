//! The app's side of a call: check the run token against the bus, validate, announce the request, wait for the
//! person (or the clock), answer. The value enters only through `answer`, goes only to the `Store`, and is
//! never part of a `Response`, an event or a log line.

use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex, MutexGuard,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};

use serde_json::{Value, json};
use tokio::sync::oneshot;

use super::{
    config::{ACCOUNT, TIMEOUT, TOOL},
    store::Store,
    types::Ask,
    validation::{value, wanted},
};
use crate::{
    computer::{Content, ErrorCode, Fail, Response},
    door::bus::Bus,
};

/// What the card is told.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Notice {
    Ask(Ask),
    /// Nobody needs this card any more (answered elsewhere, or timed out).
    Done(String),
}

struct Waiter {
    ask: Ask,
    tx: oneshot::Sender<bool>,
}

pub(super) struct Gate {
    bus: Bus,
    store: Arc<dyn Store>,
    notify: Box<dyn Fn(Notice) + Send + Sync>,
    timeout: Duration,
    seq: AtomicU64,
    waiting: Mutex<HashMap<String, Waiter>>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn fail(code: ErrorCode, message: impl Into<String>) -> Response {
    Response { ok: false, content: Vec::new(), error: Some(Fail { code, message: message.into() }) }
}

fn text(v: &Value) -> Response {
    Response { ok: true, content: vec![Content::Text { text: v.to_string() }], error: None }
}

impl Gate {
    pub(super) fn new(bus: Bus, store: Arc<dyn Store>, notify: impl Fn(Notice) + Send + Sync + 'static) -> Arc<Self> {
        Self::with_timeout(bus, store, notify, TIMEOUT)
    }

    pub(super) fn with_timeout(bus: Bus, store: Arc<dyn Store>, notify: impl Fn(Notice) + Send + Sync + 'static, timeout: Duration) -> Arc<Self> {
        Arc::new(Self { bus, store, notify: Box::new(notify), timeout, seq: AtomicU64::new(0), waiting: Mutex::new(HashMap::new()) })
    }

    /// One `request_secret` call, from asking to the person's answer.
    pub(super) async fn call(&self, token: &str, tool: &str, args: &Value) -> Response {
        let Some((info, _gone)) = self.bus.caller(token) else {
            return fail(ErrorCode::UnknownCaller, "this run is not one Kun started (or it has ended); request_secret is only for runs started from Kun");
        };
        if tool != TOOL {
            return fail(ErrorCode::BadArgs, format!("unknown tool {tool}"));
        }
        let want = match wanted(args) {
            Ok(w) => w,
            Err(e) => return fail(ErrorCode::BadArgs, e),
        };
        let id = format!("s{}-{}", self.seq.fetch_add(1, Ordering::Relaxed), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis()));
        let ask = Ask { id: id.clone(), name: want.name.clone(), reason: want.reason, env: want.env, from: info.provider_label };
        let (tx, rx) = oneshot::channel();
        lock(&self.waiting).insert(id.clone(), Waiter { ask: ask.clone(), tx });
        (self.notify)(Notice::Ask(ask));
        let saved = matches!(tokio::time::timeout(self.timeout, rx).await, Ok(Ok(true)));
        if lock(&self.waiting).remove(&id).is_some() {
            (self.notify)(Notice::Done(id));
        }
        if saved {
            text(&json!({ "saved": true, "name": want.name, "read_with": format!("security find-generic-password -s {} -a {ACCOUNT} -w", want.name) }))
        } else {
            text(&json!({ "declined": true }))
        }
    }

    /// Every card still waiting (a card that mounts late asks for them).
    pub(super) fn open(&self) -> Vec<Ask> {
        let mut all: Vec<Ask> = lock(&self.waiting).values().map(|w| w.ask.clone()).collect();
        all.sort_by(|a, b| a.id.cmp(&b.id));
        all
    }

    /// The person's answer: `Some(value)` saves it, `None` declines. A refused write leaves the card open so the
    /// person can try again or decline; the error never contains the value.
    pub(super) fn answer(&self, id: &str, secret: Option<String>) -> Result<(), String> {
        let Some(secret) = secret else {
            return self.close(id, false);
        };
        let checked = value(&secret);
        let name = lock(&self.waiting).get(id).map(|w| w.ask.name.clone());
        let done = match (checked, name) {
            (Err(e), _) => Err(e),
            (Ok(()), None) => Err("this request is no longer open".to_owned()),
            (Ok(()), Some(name)) => self.store.set(&name, &secret),
        };
        super::wipe(secret);
        done?;
        self.close(id, true)
    }

    fn close(&self, id: &str, saved: bool) -> Result<(), String> {
        match lock(&self.waiting).remove(id) {
            Some(w) => {
                let _ = w.tx.send(saved);
                (self.notify)(Notice::Done(id.to_owned()));
                Ok(())
            }
            None if saved => Ok(()),
            None => Err("this request is no longer open".to_owned()),
        }
    }
}
