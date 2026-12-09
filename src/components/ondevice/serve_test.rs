use std::sync::{
    Arc, Mutex,
    atomic::{AtomicUsize, Ordering},
};

use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

use super::*;

const MODEL: &str = "/m/MiniCPM5-2B-Q4_K_M.gguf";

fn sup() -> &'static Supervisor {
    Box::leak(Box::new(Supervisor::default()))
}

fn ctx(port: u16) -> Ctx {
    Ctx { port, binary: PathBuf::from("/nonexistent/llama-server"), model: PathBuf::from(MODEL), log: std::env::temp_dir().join("kun-local-test.log") }
}

fn props(alias: &str, path: &str) -> Value {
    json!({ "model_alias": alias, "model_path": path, "total_slots": 1, "default_generation_settings": { "n_ctx": 8192 } })
}

/// What a fake server saw: method, path, body.
type Seen = Arc<Mutex<Vec<(String, String, String)>>>;

struct Fake {
    port: u16,
    seen: Seen,
    max_inflight: Arc<AtomicUsize>,
}

impl Fake {
    fn completions(&self) -> usize {
        self.seen.lock().unwrap().iter().filter(|(m, p, _)| m == "POST" && p == "/v1/chat/completions").count()
    }
    fn methods(&self) -> Vec<String> {
        self.seen.lock().unwrap().iter().map(|(m, p, _)| format!("{m} {p}")).collect()
    }
}

/// A loopback HTTP server: `props` answers /props, `completion` answers a completion (status, body, delay).
async fn fake(props: Value, completion: (u16, String, Duration)) -> Fake {
    let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = l.local_addr().unwrap().port();
    let seen: Seen = Arc::default();
    let (inflight, max_inflight) = (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
    let (s2, i2, m2) = (Arc::clone(&seen), Arc::clone(&inflight), Arc::clone(&max_inflight));
    tokio::spawn(async move {
        loop {
            let Ok((mut sock, _)) = l.accept().await else { return };
            let (seen, inflight, max, props, completion) = (Arc::clone(&s2), Arc::clone(&i2), Arc::clone(&m2), props.clone(), completion.clone());
            tokio::spawn(async move {
                let mut buf = Vec::new();
                let mut tmp = [0u8; 4096];
                let head_end = loop {
                    if let Some(p) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        break p + 4;
                    }
                    match sock.read(&mut tmp).await {
                        Ok(0) | Err(_) => return,
                        Ok(n) => buf.extend_from_slice(&tmp[..n]),
                    }
                };
                let head = String::from_utf8_lossy(&buf[..head_end]).to_string();
                let want: usize = head.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").and_then(|v| v.trim().parse().ok())).unwrap_or(0);
                while buf.len() < head_end + want {
                    match sock.read(&mut tmp).await {
                        Ok(0) | Err(_) => break,
                        Ok(n) => buf.extend_from_slice(&tmp[..n]),
                    }
                }
                let mut first = head.lines().next().unwrap_or("").split_whitespace();
                let (method, path) = (first.next().unwrap_or("").to_owned(), first.next().unwrap_or("").to_owned());
                seen.lock().unwrap().push((method.clone(), path.clone(), String::from_utf8_lossy(&buf[head_end..]).to_string()));
                let (code, body) = match (method.as_str(), path.as_str()) {
                    ("GET", "/health") => (200, "{\"status\":\"ok\"}".to_owned()),
                    ("GET", "/props") => (200, props.to_string()),
                    ("POST", "/v1/chat/completions") => {
                        let now = inflight.fetch_add(1, Ordering::SeqCst) + 1;
                        max.fetch_max(now, Ordering::SeqCst);
                        tokio::time::sleep(completion.2).await;
                        inflight.fetch_sub(1, Ordering::SeqCst);
                        (completion.0, completion.1.clone())
                    }
                    _ => (404, "{}".to_owned()),
                };
                let _ = sock.write_all(format!("HTTP/1.1 {code} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes()).await;
                let _ = sock.shutdown().await;
            });
        }
    });
    Fake { port, seen, max_inflight }
}

fn chat(content: &Value) -> String {
    json!({ "choices": [{ "finish_reason": "stop", "message": { "content": content.to_string() } }] }).to_string()
}

const NOW: Duration = Duration::ZERO;

fn reason(r: &Reply) -> String {
    match r {
        Reply::Fail { reason, .. } => reason.clone(),
        other => panic!("not a failure: {other:?}"),
    }
}

#[test]
fn only_our_model_on_our_alias_is_ours() {
    let m = Path::new(MODEL);
    assert!(ours(&props(ALIAS, MODEL), m));
    assert!(!ours(&props("llama", MODEL), m), "another alias");
    assert!(!ours(&props(ALIAS, "/other/model.gguf"), m), "our alias on another file");
    assert!(!ours(&json!({ "model_alias": ALIAS }), m), "no path to check");
    let mut four = props(ALIAS, MODEL);
    four["total_slots"] = json!(4);
    assert!(!ours(&four, m), "not one slot");
    assert!(!ours(&json!("nope"), m));
}

#[test]
fn the_server_is_loopback_only_on_its_own_port_with_one_slot_and_no_web_page() {
    let a = args(Path::new(MODEL), PORT);
    let at = |k: &str| a.iter().position(|x| x == k).map(|i| a[i + 1].clone());
    assert_eq!(at("--host").as_deref(), Some("127.0.0.1"));
    assert_eq!(at("--port").as_deref(), Some("18391"));
    assert_eq!(at("-c").as_deref(), Some("8192"));
    assert_eq!(at("-np").as_deref(), Some("1"));
    assert_eq!(at("-m").as_deref(), Some(MODEL));
    assert_eq!(at("--alias").as_deref(), Some(ALIAS));
    assert_eq!(at("--sleep-idle-seconds").as_deref(), Some("120"));
    assert!(a.contains(&"--no-webui".to_owned()));
    assert!(!a.iter().any(|x| x.contains("0.0.0.0")));
    assert!(![3000, 3001, 3002, 8082, 20128, 8091, 8092].contains(&PORT), "no other feature's port");
    let s = spec(&ctx(PORT));
    assert_eq!(s.health_path.as_deref(), Some("/health"));
    assert_eq!(s.name, CHILD);
}

#[test]
fn the_request_is_the_one_kun_measured() {
    let m = vec![json!({ "role": "user", "content": "x" })];
    let schema = json!({ "type": "object" });
    let b = request_body(&m, &schema, 260, 400);
    assert_eq!(b["temperature"], json!(1));
    assert_eq!(b["top_p"], json!(0.95));
    assert_eq!(b["min_p"], json!(0));
    assert_eq!(b["seed"], json!(7));
    assert_eq!(b["max_tokens"], json!(660));
    assert_eq!(b["stream"], json!(false));
    assert_eq!(b["thinking_budget_tokens"], json!(400));
    assert_eq!(b["chat_template_kwargs"], json!({ "enable_thinking": true }));
    assert_eq!(b["response_format"], json!({ "type": "json_schema", "json_schema": { "name": "reply", "strict": true, "schema": { "type": "object" } } }));
    let off = request_body(&m, &schema, 260, 0);
    assert_eq!(off["max_tokens"], json!(260));
    assert_eq!(off["chat_template_kwargs"], json!({ "enable_thinking": false }));
    assert!(off.get("thinking_budget_tokens").is_none());
}

#[tokio::test]
async fn a_stranger_on_the_port_is_never_sent_a_word() {
    for answer in [props("llama.cpp", "/x.gguf"), props(ALIAS, "/somebody/elses.gguf"), json!({ "hello": "world" })] {
        let f = fake(answer, (200, chat(&json!({ "kind": "unsure" })), NOW)).await;
        assert_eq!(ensure(sup(), &ctx(f.port)).await, Err("port_busy"));
        let r = ask(sup(), &ctx(f.port), "decide", "fix the login bug please", None, LIMIT).await;
        assert_eq!(reason(&r), "port_busy");
        assert_eq!(f.completions(), 0, "the text never reached the stranger");
        assert!(f.methods().iter().all(|m| m == "GET /props"), "only the identity question was asked: {:?}", f.methods());
    }
}

#[tokio::test]
async fn nothing_on_the_port_and_no_runner_is_a_start_failure_not_a_hang() {
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = l.local_addr().unwrap().port();
    drop(l);
    let r = ask(sup(), &ctx(port), "decide", "fix the login bug please", None, LIMIT).await;
    assert!(matches!(reason(&r).as_str(), "start_failed" | "port_busy"), "{r:?}");
}

#[tokio::test]
async fn our_own_server_is_used_and_its_decision_is_checked() {
    let f = fake(props(ALIAS, MODEL), (200, chat(&json!({ "why": "x", "kind": "delegate", "dept": "support", "route": "quick", "reply": "" })), NOW)).await;
    let r = ask(sup(), &ctx(f.port), "decide", "a mother cannot see her son's homework", None, LIMIT).await;
    let Reply::Decide { decision, .. } = r else { panic!("{r:?}") };
    assert_eq!((decision.kind.as_str(), decision.dept.as_deref(), decision.route.as_deref()), ("delegate", Some("support"), Some("quick")));
    assert_eq!(f.completions(), 1);
    let body: Value = serde_json::from_str(&f.seen.lock().unwrap().iter().find(|(m, _, _)| m == "POST").unwrap().2).unwrap();
    assert!(body["messages"][1]["content"].as_str().unwrap().contains("a mother cannot see her son's homework"));
    assert_eq!(body["thinking_budget_tokens"], json!(400));
    // The gate's own department stands: the request tells the model, and a different answer is overruled.
    let r = ask(sup(), &ctx(f.port), "decide", "a mother cannot see her son's homework", Some("tech"), LIMIT).await;
    let Reply::Decide { decision, .. } = r else { panic!("{r:?}") };
    assert_eq!(decision.dept.as_deref(), Some("tech"));
}

#[tokio::test]
async fn a_bad_answer_a_cut_off_one_a_server_error_and_a_slow_one_each_fail_by_name() {
    let cases: [(u16, String, &str); 4] = [
        (500, "{}".into(), "status"),
        (200, json!({ "choices": [{ "finish_reason": "length", "message": { "content": "{}" } }] }).to_string(), "cut_off"),
        (200, json!({ "choices": [{ "finish_reason": "stop", "message": { "content": "not json" } }] }).to_string(), "bad_json"),
        (200, chat(&json!({ "kind": "poetry" })), "bad_reply"),
    ];
    for (code, body, want) in cases {
        let f = fake(props(ALIAS, MODEL), (code, body, NOW)).await;
        assert_eq!(reason(&ask(sup(), &ctx(f.port), "decide", "fix the login bug please", None, LIMIT).await), want);
    }
    let slow = fake(props(ALIAS, MODEL), (200, chat(&json!({ "kind": "unsure" })), Duration::from_secs(5))).await;
    assert_eq!(reason(&ask(sup(), &ctx(slow.port), "decide", "fix the login bug please", None, Duration::from_millis(400)).await), "timeout");
}

#[tokio::test]
async fn two_calls_are_never_in_the_model_at_once() {
    let f = fake(props(ALIAS, MODEL), (200, chat(&json!({ "kind": "unsure" })), Duration::from_millis(150))).await;
    let c = ctx(f.port);
    let (a, b, c3) = tokio::join!(ask(sup(), &c, "decide", "first message here", None, LIMIT), ask(sup(), &c, "decide", "second message here", None, LIMIT), ask(sup(), &c, "decide", "third message here", None, LIMIT));
    assert!(a.is_ok());
    let _ = (b, c3);
    assert_eq!(f.max_inflight.load(Ordering::SeqCst), 1);
    assert_eq!(f.completions(), 3, "they queued, none was dropped");
}

#[tokio::test]
async fn nothing_empty_unknown_or_too_long_is_sent() {
    let f = fake(props(ALIAS, MODEL), (200, chat(&json!({ "kind": "unsure" })), NOW)).await;
    let c = ctx(f.port);
    assert_eq!(reason(&ask(sup(), &c, "decide", "   ", None, LIMIT).await), "bad_request");
    for op in ["split", "brief"] {
        assert_eq!(reason(&ask(sup(), &c, op, "fix the login bug please", None, LIMIT).await), "bad_request", "the 2B only decides: {op}");
    }
    assert_eq!(reason(&ask(sup(), &c, "decide", &"x".repeat(6001), None, LIMIT).await), "too_long");
    assert!(f.methods().is_empty(), "no connection was made");
}

/// The real thing, once, by hand: `KUN_REAL_RUNNER=/path/to/llama-server cargo test real_run -- --ignored --nocapture`.
/// Uses the model already in `~/.kun/machine/models/` on a spare port; prints times and the server's memory; stops the server.
#[tokio::test]
#[ignore = "needs a real llama-server and the real model; run by hand"]
async fn real_run_on_this_computer() {
    let Some(binary) = std::env::var_os("KUN_REAL_RUNNER").map(PathBuf::from) else { return };
    let model = crate::voice::model::models_dir().join(super::super::catalog::MODEL_FILE);
    assert!(model.is_file(), "the model is not on this computer");
    let port: u16 = std::env::var("KUN_REAL_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(18392);
    let c = Ctx { port, binary, model, log: std::env::temp_dir().join("kun-real-run.log") };
    let sup = sup();
    let text = "a mother cannot see her son's homework";
    for (op, text) in [("decide", text), ("decide", "hi"), ("decide", "اكتب منشور عن بداية العام الدراسي")] {
        let r = ask(sup, &c, op, text, None, Duration::from_mins(1)).await;
        println!("{op} {text:?} -> {}", serde_json::to_string(&r).unwrap());
        let pid = std::process::Command::new("pgrep").args(["-f", &format!("--port {port}")]).output().map(|o| String::from_utf8_lossy(&o.stdout).lines().next().unwrap_or("").to_owned()).unwrap_or_default();
        let rss = std::process::Command::new("ps").args(["-o", "rss=", "-p", &pid]).output().map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned()).unwrap_or_default();
        println!("   server pid {pid}, rss {rss} KB");
    }
    sup.stop_all();
}

#[tokio::test]
async fn next_never_starts_the_server_and_serving_needs_a_child_of_ours() {
    let f = fake(props(ALIAS, MODEL), (200, chat(&json!({ "text": "go on" })), NOW)).await;
    let s = sup();
    // Something answers on the port, but it is not our child: not serving, nothing is sent.
    assert!(!serving(s, f.port));
    assert_eq!(next(s, &ctx(f.port), "<person>hi</person>", Duration::from_secs(2)).await, None);
    assert_eq!(f.completions(), 0);
    assert!(f.methods().is_empty(), "not even a props call: {:?}", f.methods());
    assert_eq!(next(s, &ctx(f.port), "   ", Duration::from_secs(2)).await, None);
    assert_eq!(next(s, &ctx(f.port), &"x".repeat(NEXT_BYTES + 1), Duration::from_secs(2)).await, None);
}
