//! The tap: a dev-only recording proxy (cargo feature `agent-tap`, never shipped). `machine --agent-tap <port>
//! <upstream> [--out DIR]` listens on 127.0.0.1:<port>, forwards every request to `<upstream>` and records each
//! `POST /v1/messages` exchange, redacted, as `NNN.json`. It exists to watch the public wire format of an agent
//! CLI pointed at a free upstream; never aim it at a paid or subscription login.
//!
//! The CLI is given only a placeholder token. When the upstream needs a key, the tap adds it itself from the env
//! variable `AGENT_TAP_UPSTREAM_KEY`, so the key is never in a recorded header.

pub mod http;
pub mod redact;
#[cfg(test)]
#[path = "redact_test.rs"]
mod tests;

use std::{
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
};

use futures_util::StreamExt as _;
use serde_json::{Value, json};
use tokio::net::{TcpListener, TcpStream};

pub use redact::Redactor;

pub struct TapConfig {
    pub port: u16,
    pub upstream: String,
    pub out_dir: PathBuf,
    pub upstream_key: Option<String>,
    /// Stop recording after this many files (forwarding goes on).
    pub max_records: usize,
}

struct Shared {
    cfg: TapConfig,
    client: reqwest::Client,
    redactor: Redactor,
    next: AtomicUsize,
}

/// Listens until the process is stopped.
///
/// # Errors
/// When the port cannot be bound.
pub async fn serve(cfg: TapConfig, extra_swaps: Vec<(String, String)>) -> std::io::Result<()> {
    std::fs::create_dir_all(&cfg.out_dir)?;
    let existing = std::fs::read_dir(&cfg.out_dir)?.filter_map(Result::ok).count();
    let mut swaps = extra_swaps;
    if let Some(k) = &cfg.upstream_key {
        swaps.push((k.clone(), "<KEY>".into()));
    }
    let listener = TcpListener::bind(("127.0.0.1", cfg.port)).await?;
    eprintln!("agent-tap: 127.0.0.1:{} -> {} (recording to {})", cfg.port, cfg.upstream, cfg.out_dir.display());
    let shared = Arc::new(Shared {
        cfg,
        client: reqwest::Client::builder().build().map_err(std::io::Error::other)?,
        redactor: Redactor::new(&swaps),
        next: AtomicUsize::new(existing + 1),
    });
    loop {
        let (sock, _) = listener.accept().await?;
        let shared = Arc::clone(&shared);
        tokio::spawn(async move {
            if let Err(e) = handle(sock, &shared).await {
                eprintln!("agent-tap: {e}");
            }
        });
    }
}

fn recordable(method: &str, target: &str) -> bool {
    let path = target.split('?').next().unwrap_or(target);
    method == "POST" && path == "/v1/messages"
}

async fn handle(mut sock: TcpStream, sh: &Shared) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let Some(req) = http::read_request(&mut sock).await? else { return Ok(()) };
    let url = format!("{}{}", sh.cfg.upstream.trim_end_matches('/'), req.target);
    let mut up = sh.client.request(req.method.parse()?, &url);
    for (k, v) in &req.headers {
        let l = k.to_lowercase();
        let own_auth = sh.cfg.upstream_key.is_some() && matches!(l.as_str(), "authorization" | "x-api-key");
        if own_auth || matches!(l.as_str(), "host" | "content-length" | "connection" | "accept-encoding" | "transfer-encoding") {
            continue;
        }
        up = up.header(k, v);
    }
    up = up.header("accept-encoding", "identity");
    if let Some(key) = &sh.cfg.upstream_key {
        up = up.bearer_auth(key);
    }
    let resp = up.body(req.body.clone()).send().await?;
    let status = resp.status().as_u16();
    let headers: Vec<(String, String)> =
        resp.headers().iter().map(|(k, v)| (k.to_string(), String::from_utf8_lossy(v.as_bytes()).into_owned())).collect();
    http::write_head(&mut sock, status, &headers).await?;
    let mut raw = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        raw.extend_from_slice(&chunk);
        http::write_chunk(&mut sock, &chunk).await?;
    }
    http::write_end(&mut sock).await?;
    if recordable(&req.method, &req.target) {
        record(sh, &req, status, &headers, &raw)?;
    }
    Ok(())
}

fn record(sh: &Shared, req: &http::Req, status: u16, resp_headers: &[(String, String)], raw: &[u8]) -> std::io::Result<()> {
    let n = sh.next.fetch_add(1, Ordering::SeqCst);
    if n > sh.cfg.max_records {
        return Ok(());
    }
    let (kept, dropped) = sh.redactor.headers(&req.headers);
    let body: Value = serde_json::from_slice(&req.body).map_or(Value::Null, |b| sh.redactor.request(&b));
    let rkept = sh.redactor.response_headers(resp_headers);
    let doc = json!({
        "note": "redacted recording: system text and tool descriptions are length markers; auth headers dropped",
        "request": { "method": req.method, "path": req.target, "headers": kept, "dropped_headers": dropped, "body": body },
        "response": { "status": status, "headers": rkept, "body": sh.redactor.body(&String::from_utf8_lossy(raw)) },
    });
    let text = serde_json::to_string_pretty(&doc).map_err(std::io::Error::other)?;
    std::fs::write(sh.cfg.out_dir.join(format!("{n:03}.json")), text)
}
