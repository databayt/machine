//! A fake report service (an HTTP server on a local port that keeps the contract of `/v1/loop`, `/v1/claims`, the queue and
//! the decisions) and a fake outside world for a tick (models, GitHub, notification, fix run). Only tests use it.

use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

use serde_json::{Value, json};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

use super::{
    act::{Said, Source},
    config::Config,
    fix::Fixer,
    github::Info,
    hooks::Hooks,
    types::{Facts, Issue, Line, Outcome, Verdict},
};

/// What the fake service holds and what it was asked.
#[derive(Default)]
pub(super) struct Service {
    pub(super) config: Value,
    pub(super) paused: Option<Value>,
    pub(super) work: Vec<Value>,
    pub(super) reports: Vec<Value>,
    pub(super) claims: HashMap<String, String>,
    pub(super) decisions: Vec<(String, Value)>,
    pub(super) pauses: Vec<Value>,
    /// Every request: method, path, the Authorization header.
    pub(super) hits: Vec<(String, String, String)>,
    pub(super) down: bool,
    pub(super) forbidden: bool,
    pub(super) pause_fails: bool,
}

pub(super) type Shared = Arc<Mutex<Service>>;

fn reply(status: u16, body: &Value) -> String {
    let text = body.to_string();
    format!("HTTP/1.1 {status} X\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{text}", text.len())
}

fn route(s: &mut Service, method: &str, path: &str, auth: &str, body: &Value) -> (u16, Value) {
    s.hits.push((method.into(), path.into(), auth.into()));
    if s.down {
        return (503, json!({"error": "down"}));
    }
    if s.forbidden {
        return (403, json!({"error": "forbidden"}));
    }
    let p = path.split('?').next().unwrap_or_default();
    let p = p.strip_prefix("/api/machine/reports").or_else(|| p.strip_prefix("/v1")).unwrap_or(p);
    match (method, p) {
        ("GET", "/loop") => (200, json!({"now": 1, "config": s.config, "paused": s.paused, "work": s.work})),
        ("GET", "/queue") => {
            let waiting = path.contains("waiting=1");
            let all: Vec<&Value> = s.reports.iter().filter(|r| !waiting || r["verdict"].is_null()).collect();
            (200, json!({"now": 1, "reports": all}))
        }
        ("POST", "/claims") => {
            let (key, by) = (body["key"].as_str().unwrap_or_default().to_owned(), body["by"].as_str().unwrap_or_default().to_owned());
            match s.claims.get(&key) {
                Some(holder) if *holder != by => (409, json!({"error": "claimed", "by": holder, "until": 1})),
                _ => {
                    s.claims.insert(key.clone(), by.clone());
                    (200, json!({"key": key, "by": by, "until": 1}))
                }
            }
        }
        ("POST", "/claims/release") => {
            let (key, by) = (body["key"].as_str().unwrap_or_default(), body["by"].as_str().unwrap_or_default());
            if s.claims.get(key).is_some_and(|h| h == by) {
                s.claims.remove(key);
            }
            (200, json!({"ok": true}))
        }
        ("POST", "/loop/pause") => {
            if s.pause_fails {
                return (500, json!({"error": "boom"}));
            }
            s.pauses.push(body.clone());
            s.paused = body["on"].as_bool().unwrap_or(false).then(|| json!({"by": body["by"], "why": body["why"], "at": 1_800_000_000}));
            (200, json!({"ok": true}))
        }
        ("POST", other) if other.starts_with("/reports/") && other.ends_with("/decision") => {
            let r = other.trim_start_matches("/reports/").trim_end_matches("/decision").to_owned();
            // `auto` takes the first decision only; a person's overrides.
            if body["by"] == "auto" && s.decisions.iter().any(|(x, _)| *x == r) {
                return (409, json!({"error": "decided"}));
            }
            s.decisions.push((r.clone(), body.clone()));
            for rep in &mut s.reports {
                if rep["ref"] == r.as_str() {
                    rep["verdict"] = body["verdict"].clone();
                    rep["decidedBy"] = body["by"].clone();
                }
            }
            (200, json!({"ok": true}))
        }
        _ => (404, json!({"error": "not found"})),
    }
}

async fn serve_one(mut sock: tokio::net::TcpStream, state: Shared) {
    let mut buf = Vec::new();
    let mut chunk = [0u8; 4096];
    let (head_end, len) = loop {
        let Ok(n) = sock.read(&mut chunk).await else { return };
        if n == 0 {
            return;
        }
        buf.extend_from_slice(&chunk[..n]);
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            let head = String::from_utf8_lossy(&buf[..i]).to_ascii_lowercase();
            let len = head.lines().find_map(|l| l.strip_prefix("content-length:")).and_then(|v| v.trim().parse::<usize>().ok()).unwrap_or(0);
            break (i + 4, len);
        }
    };
    while buf.len() < head_end + len {
        let Ok(n) = sock.read(&mut chunk).await else { return };
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&chunk[..n]);
    }
    let head = String::from_utf8_lossy(&buf[..head_end]).into_owned();
    let mut first = head.lines().next().unwrap_or_default().split(' ');
    let (method, path) = (first.next().unwrap_or_default().to_owned(), first.next().unwrap_or_default().to_owned());
    let auth = head.lines().find_map(|l| l.strip_prefix("authorization: ").or_else(|| l.strip_prefix("Authorization: "))).unwrap_or_default().to_owned();
    let body: Value = serde_json::from_slice(&buf[head_end..(head_end + len).min(buf.len())]).unwrap_or(Value::Null);
    let (status, out) = {
        let mut s = state.lock().unwrap();
        route(&mut s, &method, &path, &auth, &body)
    };
    let _ = sock.write_all(reply(status, &out).as_bytes()).await;
    let _ = sock.shutdown().await;
}

/// Starts the fake service; its address (`http://127.0.0.1:<port>`) and its state.
pub(super) async fn start(initial: Service) -> (String, Shared) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let state: Shared = Arc::new(Mutex::new(initial));
    let st = Arc::clone(&state);
    tokio::spawn(async move {
        loop {
            let Ok((sock, _)) = listener.accept().await else { return };
            tokio::spawn(serve_one(sock, Arc::clone(&st)));
        }
    });
    (base, state)
}

/// A waiting report of the service.
pub(super) fn report(r: &str, issue: u32, created: &str) -> Value {
    json!({"ref": r, "app": "nmbd", "repo": "databayt/nmbd", "issue": issue, "kind": "bug", "priority": "P2", "status": "open", "description": "the header is wrong", "team": false, "anonymous": false, "gibberish": false, "verdict": null, "createdAt": created, "updatedAt": 5})
}

pub(super) fn config(extra: &Value) -> Value {
    let mut c = json!({"enabled": true, "repos": [], "service_repos": ["nmbd"], "github_repos": [], "since": "2026-12-15T00:00:00+02:00", "auto_reject": true, "lead": "abdout"});
    for (k, v) in extra.as_object().into_iter().flatten() {
        c[k] = v.clone();
    }
    c
}

/// What the fake outside world did.
#[derive(Default)]
pub(super) struct World {
    pub(super) judged: usize,
    pub(super) acted: Vec<(String, u32)>,
    pub(super) fixes: usize,
    pub(super) issues: HashMap<(String, u32), Info>,
    pub(super) searched: Vec<Issue>,
}

pub(super) struct Hands {
    pub(super) world: Arc<Mutex<World>>,
    pub(super) verdict: Verdict,
    pub(super) able: bool,
}

impl Hands {
    pub(super) fn new(verdict: Verdict) -> Self {
        Self { world: Arc::new(Mutex::new(World::default())), verdict, able: false }
    }
}

impl Hooks for Hands {
    async fn judge(&self, _text: &str, _facts: &Facts, _cfg: &Config) -> Option<(Said, Outcome)> {
        self.world.lock().unwrap().judged += 1;
        Some((Said::default(), Outcome { verdict: self.verdict, why: "test" }))
    }

    async fn infos(&self, repo: &str) -> Result<HashMap<u32, Info>, String> {
        let w = self.world.lock().unwrap();
        Ok(w.issues.iter().filter(|((r, _), _)| r == repo).map(|((_, n), i)| (*n, i.clone())).collect())
    }

    async fn info(&self, repo: &str, number: u32) -> Result<Option<Info>, String> {
        Ok(self.world.lock().unwrap().issues.get(&(repo.to_owned(), number)).cloned())
    }

    async fn search(&self, _repos: &[String]) -> (Vec<Issue>, Vec<String>) {
        (self.world.lock().unwrap().searched.clone(), Vec::new())
    }

    async fn act(&self, _cfg: &Config, line: &Line, _said: &Said, _src: Source, _fixer: &Fixer) -> Result<(), String> {
        let mut w = self.world.lock().unwrap();
        w.acted.push((line.repo.clone(), line.number));
        if let Some(i) = w.issues.get_mut(&(line.repo.clone(), line.number)) {
            i.labels.push("auto-rejected".into());
        }
        Ok(())
    }

    async fn notify(&self, _held: usize) {}

    fn start_fix(&self, _fixer: &Fixer) {
        self.world.lock().unwrap().fixes += 1;
    }

    fn fixer(&self, _cfg: &Config, login: &str, proxy: Option<(String, String)>) -> Fixer {
        Fixer { login: login.to_owned(), proxy, able: self.able }
    }
}
