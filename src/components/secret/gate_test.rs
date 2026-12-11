use std::{
    sync::{Arc, Mutex},
    time::Duration,
};

use serde_json::{Value, json};

use super::{
    config::TOOL,
    gate::{Gate, Notice},
    store::Store,
};
use crate::{
    computer::ErrorCode,
    door::bus::{Bus, RunGuard, RunRecord},
    driver::{DriverKind, PermissionMode},
    model::Brain,
};

const VALUE: &str = "sk-live-VALUE-1234567890";

#[derive(Default)]
struct Memory {
    items: Mutex<Vec<(String, String)>>,
    refuse: Mutex<bool>,
}

impl Store for Memory {
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        if *self.refuse.lock().unwrap() {
            return Err("the keychain refused the write".to_owned());
        }
        self.items.lock().unwrap().push((name.to_owned(), value.to_owned()));
        Ok(())
    }
}

struct Rig {
    gate: Arc<Gate>,
    store: Arc<Memory>,
    seen: Arc<Mutex<Vec<Notice>>>,
    guard: RunGuard,
}

fn rig(timeout: Duration) -> Rig {
    let (bus, store, seen) = (Bus::default(), Arc::new(Memory::default()), Arc::new(Mutex::new(Vec::new())));
    let sink = {
        let seen = Arc::clone(&seen);
        move |n: Notice| seen.lock().unwrap().push(n)
    };
    let gate = Gate::with_timeout(bus.clone(), store.clone(), sink, timeout);
    let rec = RunRecord { job_id: "chat-1".into(), root_job: "chat-1".into(), private: false, mode: PermissionMode::Auto, driver: DriverKind::Claude, route: Brain::Claude, locked: None, cwd: "/w".into(), settings: None, depth: 0 };
    let guard = bus.register(rec).unwrap();
    Rig { gate, store, seen, guard }
}

fn args() -> Value {
    json!({ "name": "OPENAI_API_KEY", "reason": "to call the API", "env": "OPENAI_API_KEY" })
}

async fn first_id(r: &Rig) -> String {
    for _ in 0..200 {
        if let Some(a) = r.gate.open().first() {
            return a.id.clone();
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    panic!("no card was asked");
}

fn text(r: &crate::computer::Response) -> String {
    serde_json::to_string(r).unwrap()
}

#[tokio::test]
async fn saved_returns_the_name_and_never_the_value() {
    let r = rig(Duration::from_secs(30));
    let (gate, token) = (Arc::clone(&r.gate), r.guard.token().to_owned());
    let call = tokio::spawn(async move { gate.call(&token, TOOL, &args()).await });
    let id = first_id(&r).await;
    assert!(matches!(r.seen.lock().unwrap().first(), Some(Notice::Ask(a)) if a.name == "OPENAI_API_KEY" && a.from == "claude"));
    r.gate.answer(&id, Some(VALUE.to_owned())).unwrap();
    let resp = call.await.unwrap();
    assert!(resp.ok);
    let out = text(&resp);
    assert!(!out.contains(VALUE) && !out.contains("1234567890"), "{out}");
    assert!(out.contains("saved") && out.contains("security find-generic-password -s OPENAI_API_KEY -a kun -w"), "{out}");
    assert_eq!(*r.store.items.lock().unwrap(), vec![("OPENAI_API_KEY".to_owned(), VALUE.to_owned())]);
    assert!(format!("{:?}", r.seen.lock().unwrap()).find(VALUE).is_none(), "an event carried the value");
    assert_eq!(r.gate.open().len(), 0);
}

#[tokio::test]
async fn decline_and_timeout_are_declined() {
    let r = rig(Duration::from_secs(30));
    let (gate, token) = (Arc::clone(&r.gate), r.guard.token().to_owned());
    let call = tokio::spawn(async move { gate.call(&token, TOOL, &args()).await });
    let id = first_id(&r).await;
    r.gate.answer(&id, None).unwrap();
    assert_eq!(text(&call.await.unwrap()), r#"{"ok":true,"content":[{"type":"text","text":"{\"declined\":true}"}]}"#);
    assert!(r.store.items.lock().unwrap().is_empty());

    let r = rig(Duration::from_millis(20));
    let resp = r.gate.call(r.guard.token(), TOOL, &args()).await;
    assert!(text(&resp).contains("declined"));
    assert!(matches!(r.seen.lock().unwrap().last(), Some(Notice::Done(_))) && r.gate.open().is_empty());
}

#[tokio::test]
async fn a_refused_write_keeps_the_card_open_without_the_value() {
    let r = rig(Duration::from_secs(30));
    let (gate, token) = (Arc::clone(&r.gate), r.guard.token().to_owned());
    let call = tokio::spawn(async move { gate.call(&token, TOOL, &args()).await });
    let id = first_id(&r).await;
    *r.store.refuse.lock().unwrap() = true;
    let err = r.gate.answer(&id, Some(VALUE.to_owned())).unwrap_err();
    assert!(!err.contains(VALUE));
    assert_eq!(r.gate.open().len(), 1);
    assert!(r.gate.answer(&id, Some("a\nb".to_owned())).is_err());
    assert!(r.gate.answer("nope", Some(VALUE.to_owned())).is_err());
    r.gate.answer(&id, None).unwrap();
    assert!(text(&call.await.unwrap()).contains("declined"));
}

#[tokio::test]
async fn only_a_run_kun_started_may_ask_and_the_name_is_checked() {
    let r = rig(Duration::from_secs(30));
    let stranger = r.gate.call("not-a-token", TOOL, &args()).await;
    assert!(!stranger.ok && stranger.error.unwrap().code == ErrorCode::UnknownCaller);
    let bad = r.gate.call(r.guard.token(), TOOL, &json!({ "name": "a b; rm -rf", "reason": "x" })).await;
    assert!(!bad.ok && bad.error.unwrap().code == ErrorCode::BadArgs);
    let other = r.gate.call(r.guard.token(), "left_click", &args()).await;
    assert!(!other.ok);
    assert_eq!(r.gate.open().len(), 0);
}

#[cfg(unix)]
#[tokio::test]
async fn the_socket_requires_the_token_end_to_end() {
    let r = rig(Duration::from_secs(30));
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("s.sock");
    let listener = super::server::bind(&path).await.unwrap();
    tokio::spawn(super::server::serve_on(Arc::clone(&r.gate), listener));
    let nope = super::proxy::forward(&path, "wrong", TOOL, args()).await;
    assert!(!nope.ok);
    let (p, token) = (path.clone(), r.guard.token().to_owned());
    let call = tokio::spawn(async move { super::proxy::forward(&p, &token, TOOL, args()).await });
    let id = first_id(&r).await;
    r.gate.answer(&id, Some(VALUE.to_owned())).unwrap();
    let resp = call.await.unwrap();
    assert!(resp.ok && !text(&resp).contains(VALUE));
}
