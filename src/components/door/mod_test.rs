use std::{
    ffi::OsString,
    path::Path,
    time::{Duration, SystemTime},
};

use super::{
    asker::{Asker, WebAsker},
    actions::bus_image,
    files::write_alive,
    serve::{run, running, serve},
    *,
};
use crate::driver::Event;

fn seats() -> Vec<String> {
    vec!["chatgpt".to_owned(), "glm".to_owned()]
}

fn spool() -> tempfile::TempDir {
    let t = tempfile::tempdir().unwrap();
    ensure_dirs(t.path()).unwrap();
    t
}

fn drop_request(dir: &Path, id: &str, body: &str) {
    std::fs::write(dir.join("in").join(format!("{id}.json")), body).unwrap();
}

fn body(id: &str, seat: &str, prompt: &str) -> String {
    serde_json::json!({ "id": id, "seat": seat, "prompt": prompt, "created_at": "2026-12-05T10:00:00Z" }).to_string()
}

fn out(dir: &Path, id: &str) -> serde_json::Value {
    serde_json::from_str(&std::fs::read_to_string(dir.join("out").join(format!("{id}.json"))).unwrap()).unwrap()
}

#[test]
fn the_folder_is_the_env_or_door_under_the_machine_dir() {
    let machine = Path::new("/home/a/.kun/machine");
    assert_eq!(resolve_dir(None, machine), machine.join("door"));
    assert_eq!(resolve_dir(Some(OsString::new()), machine), machine.join("door"));
    assert_eq!(resolve_dir(Some("/tmp/d".into()), machine), Path::new("/tmp/d"));
}

#[test]
fn a_request_id_is_a_plain_word() {
    for ok in ["3f2b8c1e-aaaa-bbbb-cccc-0123456789ab", "a", "A1-b2"] {
        assert!(valid_id(ok), "{ok}");
    }
    for bad in ["", "-x", "../x", "a/b", "a.b", "a b", &"a".repeat(65)] {
        assert!(!valid_id(bad), "{bad:?}");
    }
    assert_eq!(request_stem("abc.json"), Some("abc"));
    assert_eq!(request_stem("abc.tmp"), None);
    assert_eq!(request_stem("../x.json"), None);
    assert_eq!(request_stem(".json"), None);
}

#[test]
fn a_request_is_checked_against_its_file_name_the_seats_and_the_prompt_limit() {
    let ok = parse_request("r1", &body("r1", "chatgpt", "hello"), &seats()).unwrap();
    assert_eq!((ok.seat.as_str(), ok.prompt.as_str()), ("chatgpt", "hello"));
    let why = |stem: &str, text: &str| parse_request(stem, text, &seats()).unwrap_err();
    assert!(why("r1", &body("other", "chatgpt", "x")).contains("does not match"));
    assert!(why("r1", &body("r1", "grok", "x")).contains("unknown seat"), "a seat without an adapter is not offered");
    assert!(why("r1", &body("r1", "../etc", "x")).contains("unknown seat"));
    assert!(why("r1", &body("r1", "chatgpt", "  ")).contains("empty"));
    let big = "x".repeat(crate::brainstorm::MAX_PROMPT_BYTES + 1);
    assert!(why("r1", &body("r1", "chatgpt", &big)).contains("larger"));
    assert!(why("r1", "{not json").contains("unreadable"));
    assert!(why("../r1", &body("../r1", "chatgpt", "x")).contains("bad request id"));
    // The largest prompt passes.
    let max = "y".repeat(crate::brainstorm::MAX_PROMPT_BYTES);
    assert!(parse_request("r1", &body("r1", "chatgpt", &max), &seats()).is_ok());
}

#[test]
fn a_reply_is_the_final_answer_or_the_seats_own_error() {
    let text = |t: &str| Event::Text { text: t.to_owned() };
    let done = |ok, r: Option<&str>| Event::Done { session: None, ok, result: r.map(str::to_owned) };
    let tool = Event::Tool { id: None, parent: None, name: "ChatGPT (web)".to_owned(), summary: None, line: None };
    let good = reply_from("r", &[tool.clone(), text("a"), done(true, Some("final"))]);
    assert_eq!(good, Reply::answer("r", "final".to_owned()));
    assert_eq!(reply_from("r", &[text("only text")]).text.as_deref(), Some("only text"));
    let login = reply_from("r", &[tool.clone(), Event::Error { message: "login: ChatGPT needs you to sign in".to_owned() }]);
    assert!(!login.ok && login.error.as_deref().is_some_and(|e| e.starts_with("login:")));
    let limit = reply_from("r", &[Event::Error { message: "limit: quota".to_owned() }]);
    assert!(limit.error.unwrap().starts_with("limit:"));
    assert!(!reply_from("r", &[tool]).ok, "no answer is a failure");
    assert!(!reply_from("r", &[done(false, None)]).ok);
    let json = serde_json::to_value(&good).unwrap();
    assert_eq!(json, serde_json::json!({ "id": "r", "ok": true, "text": "final" }), "absent fields are left out");
}

#[test]
fn stale_work_is_what_is_older_than_five_minutes() {
    let now = SystemTime::now();
    let files = vec![
        ("old".to_owned(), now - Duration::from_mins(6)),
        ("young".to_owned(), now - Duration::from_mins(1)),
        ("future".to_owned(), now + Duration::from_mins(1)),
    ];
    assert_eq!(stale_work(&files, now, STALE_AFTER), ["old"]);
}

#[test]
fn the_alive_file_carries_the_pid_and_the_time() {
    let v: serde_json::Value = serde_json::from_str(&alive_text(42, 1_700_000_000_123)).unwrap();
    assert_eq!(v, serde_json::json!({ "pid": 42, "at": 1_700_000_000_123_u64, "bus": 1 }));
}

#[test]
fn claiming_renames_into_work_and_only_one_reader_wins() {
    let t = spool();
    drop_request(t.path(), "r1", &body("r1", "chatgpt", "hi"));
    assert!(claim(t.path(), "r1").unwrap());
    assert!(t.path().join("work/r1.json").exists() && !t.path().join("in/r1.json").exists());
    assert!(!claim(t.path(), "r1").unwrap(), "already claimed");
}

#[test]
fn an_invalid_request_is_answered_and_a_valid_one_is_taken_oldest_first_one_per_seat() {
    let t = spool();
    let dir = t.path();
    drop_request(dir, "bad", &body("bad", "nowhere", "hi"));
    drop_request(dir, "a1", &body("a1", "chatgpt", "first"));
    std::thread::sleep(Duration::from_millis(20));
    drop_request(dir, "a2", &body("a2", "chatgpt", "second"));
    std::fs::write(dir.join("in/half.tmp"), "{").unwrap();
    let only = vec!["chatgpt".to_owned()];
    let taken = take_requests(dir, &only);
    let ids: Vec<&str> = taken.iter().map(|r| r.id.as_str()).collect();
    assert_eq!(ids, ["a1"], "the second request for the same seat waits");
    assert!(dir.join("in/a2.json").exists(), "left in place for the next pass");
    assert!(dir.join("in/half.tmp").exists(), "a client's temporary file is never touched");
    let rejected = out(dir, "bad");
    assert_eq!(rejected["ok"], false);
    assert!(rejected["error"].as_str().unwrap().contains("unknown seat"));
    assert!(!dir.join("work/bad.json").exists());
    running().remove("chatgpt");
}

struct Echo;

impl Asker for Echo {
    fn ask(&self, seat: &str, prompt: &str) -> impl std::future::Future<Output = Vec<Event>> + Send {
        std::future::ready(vec![Event::Done { session: None, ok: true, result: Some(format!("{seat}:{prompt}")) }])
    }
}

#[tokio::test]
async fn a_served_request_leaves_its_answer_and_frees_the_seat() {
    let t = spool();
    let dir = t.path();
    drop_request(dir, "r9", &body("r9", "glm", "ping"));
    let only = vec!["glm".to_owned()];
    let taken = take_requests(dir, &only);
    assert_eq!(taken.len(), 1);
    assert!(running().contains("glm"));
    serve(dir, &Echo, taken.into_iter().next().unwrap()).await;
    assert_eq!(out(dir, "r9"), serde_json::json!({ "id": "r9", "ok": true, "text": "glm:ping" }));
    assert!(!dir.join("work/r9.json").exists(), "the claimed file goes once answered");
    assert!(!running().contains("glm"));
    assert!(!dir.join("out/r9.tmp").exists());
}

#[test]
fn start_up_answers_work_cut_off_by_a_quit_and_leaves_fresh_work_alone() {
    let t = spool();
    let dir = t.path();
    for id in ["cut", "fresh"] {
        std::fs::write(dir.join("work").join(format!("{id}.json")), body(id, "chatgpt", "x")).unwrap();
    }
    let old = std::fs::File::options().write(true).open(dir.join("work/cut.json")).unwrap();
    old.set_modified(SystemTime::now() - Duration::from_mins(10)).unwrap();
    assert_eq!(clean_stale(dir, SystemTime::now()), 1);
    assert_eq!(out(dir, "cut"), serde_json::json!({ "id": "cut", "ok": false, "error": "interrupted" }));
    assert!(!dir.join("work/cut.json").exists());
    assert!(dir.join("work/fresh.json").exists());
}

#[cfg(unix)]
#[test]
fn what_the_door_writes_is_owner_only() {
    use std::os::unix::fs::PermissionsExt as _;
    let t = spool();
    write_out(t.path(), &Reply::failure("r", "x")).unwrap();
    write_alive(t.path(), 1);
    for file in ["out/r.json", "alive"] {
        let mode = std::fs::metadata(t.path().join(file)).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600, "{file}");
    }
    let dir_mode = std::fs::metadata(t.path().join("in")).unwrap().permissions().mode() & 0o777;
    assert_eq!(dir_mode, 0o700);
}

/// The live bus, without the app window: a real door in a temporary folder and a real agent that runs kun's
/// `scripts/bus/live.mjs` through it. Costs real runs, so it is ignored:
/// `BUS_LIVE_ONLY=codex,post BUS_LIVE_ARGS=--post cargo test --lib live_bus -- --ignored --nocapture`
#[tokio::test(flavor = "multi_thread")]
#[ignore = "starts real agents"]
async fn live_bus() {
    use crate::driver::{self, DriverKind, Job, PermissionMode};
    let door = tempfile::tempdir().unwrap();
    let work = tempfile::tempdir().unwrap();
    let kun = crate::pack::kun_dir().unwrap();
    bus::global().set_sink(|r| println!("CHAT {:?} from={} ok={} text={}", r.kind, r.from, r.ok, r.text.chars().take(160).collect::<String>()));
    let dir = door.path().to_path_buf();
    let serving = tokio::spawn(run(dir.clone(), WebAsker));
    while !dir.join("alive").is_file() {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    println!("TARGETS {}", std::fs::read_to_string(dir.join("targets.json")).unwrap());
    let only = std::env::var("BUS_LIVE_ONLY").unwrap_or_else(|_| "codex".to_owned());
    let args = std::env::var("BUS_LIVE_ARGS").unwrap_or_default();
    let job = Job {
        job_id: "live-1".into(),
        driver: DriverKind::Claude,
        prompt: format!("Run this one command with the Bash tool (timeout 600000 ms) and reply with its exact output, nothing else. Do not run anything else: node {}/scripts/bus/live.mjs --only {only} {args}", kun.display()),
        cwd: work.path().display().to_string(),
        session: None,
        timeout_secs: Some(900),
        extra_args: vec!["--model".into(), "sonnet".into()],
        env: vec![("KUN_DOOR_DIR".into(), dir.display().to_string())],
        permission_mode: PermissionMode::Auto,
        seat: None,
        thread: None,
    };
    let ctx = bus::CallerCtx { private: false, locked: None, route: crate::model::Brain::Claude, root_job: "live-1".into(), workspace: None };
    let (job, guard) = bus::global().attach(&job, &ctx);
    let mut last = String::new();
    driver::run(&job, |e| {
        if let crate::driver::Event::Done { result, ok, .. } = e {
            last = format!("ok={ok}\n{}", result.unwrap_or_default());
        }
    })
    .await
    .unwrap();
    drop(guard);
    serving.abort();
    println!("CALLER {last}");
    assert!(last.contains("pass") && !last.contains("fail   "), "{last}");
}

#[tokio::test]
async fn a_message_that_cites_a_record_gets_no_picture() {
    let got = bus_image("job-1".into(), "a poster".into(), None, None, Some("sales".into()), None, Some(true)).await;
    assert!(!got.ok);
    assert!(got.file.is_none());
    assert!(got.error.as_deref().is_some_and(|e| e.starts_with("refused:") && e.contains("private")), "{:?}", got.error);
}
