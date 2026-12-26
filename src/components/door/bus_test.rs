use std::{
    path::{Path, PathBuf},
    process::Stdio,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::Duration,
};

use serde_json::{Value, json};
use tokio::{process::Command, sync::Semaphore};

use super::*;
use crate::{
    model::Brain,
    door::Reply,
    driver::{self, DriverKind, Event, Job, PermissionMode},
};
use crate::door::{ensure_dirs, take_work, Work};

const FIXTURE: &str = include_str!("fixtures/bus.json");

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).unwrap()
}

/// A stand-in for the agents and the picture script.
#[derive(Clone)]
struct Fake {
    jobs: Arc<Mutex<Vec<Job>>>,
    images: Arc<Mutex<Vec<ImageJob>>>,
    installed: Vec<DriverKind>,
    events: Arc<Mutex<Vec<Event>>>,
    /// Agent runs wait here until a permit is added; `None` returns at once.
    hold: Option<Arc<Semaphore>>,
    /// Counts futures dropped before they finished (a cancelled run).
    dropped: Arc<AtomicUsize>,
    image_file: Arc<Mutex<Option<PathBuf>>>,
    image_error: Arc<Mutex<Option<String>>>,
    root: PathBuf,
    images_ready: bool,
    hub: bool,
}

struct DropCount(Arc<AtomicUsize>, bool);

impl Drop for DropCount {
    fn drop(&mut self) {
        if !self.1 {
            self.0.fetch_add(1, Ordering::SeqCst);
        }
    }
}

impl Fake {
    fn new(root: &Path) -> Self {
        Self {
            jobs: Arc::default(),
            images: Arc::default(),
            installed: AGENTS.iter().map(|(k, _)| *k).collect(),
            events: Arc::new(Mutex::new(vec![Event::Done { session: None, ok: true, result: Some("Looks right.".to_owned()) }])),
            hold: None,
            dropped: Arc::default(),
            image_file: Arc::default(),
            image_error: Arc::default(),
            root: root.to_path_buf(),
            images_ready: true,
            hub: false,
        }
    }

    fn holding(mut self) -> (Self, Arc<Semaphore>) {
        let s = Arc::new(Semaphore::new(0));
        self.hold = Some(s.clone());
        (self, s)
    }

    fn started(&self) -> usize {
        self.jobs.lock().unwrap().len()
    }
}

impl Runner for Fake {
    fn available(&self, kind: DriverKind) -> bool {
        self.installed.contains(&kind)
    }

    fn images_ready(&self) -> bool {
        self.images_ready
    }

    async fn hub_ready(&self) -> bool {
        self.hub
    }

    fn image_root(&self) -> Option<PathBuf> {
        Some(self.root.clone())
    }

    async fn agent(&self, job: &Job) -> Vec<Event> {
        self.jobs.lock().unwrap().push(job.clone());
        let mut mark = DropCount(self.dropped.clone(), false);
        if let Some(h) = &self.hold {
            let _ = h.acquire().await.map(tokio::sync::SemaphorePermit::forget);
        }
        mark.1 = true;
        self.events.lock().unwrap().clone()
    }

    async fn image(&self, job: &ImageJob) -> ImageOutcome {
        self.images.lock().unwrap().push(job.clone());
        if let Some(h) = &self.hold {
            let _ = h.acquire().await.map(tokio::sync::SemaphorePermit::forget);
        }
        if let Some(e) = self.image_error.lock().unwrap().clone() {
            return ImageOutcome { file: None, error: Some(e) };
        }
        let file = self.image_file.lock().unwrap().clone().unwrap_or_else(|| {
            let f = job.out.join("picture.jpg");
            std::fs::write(&f, b"jpg").unwrap();
            f
        });
        ImageOutcome { file: Some(file), error: None }
    }
}

/// The results the chat would get.
fn collect(bus: &Bus) -> Arc<Mutex<Vec<BusResult>>> {
    let got = Arc::new(Mutex::new(Vec::new()));
    let sink = got.clone();
    bus.set_sink(move |r| sink.lock().unwrap().push(r));
    got
}

fn record(driver: DriverKind) -> RunRecord {
    RunRecord { job_id: "chat-1".into(), root_job: "chat-1".into(), private: false, mode: PermissionMode::Auto, driver, route: Brain::Claude, locked: None, cwd: "/work/here".into(), settings: None, depth: 0 }
}

fn request(from: Option<&str>, target: &str, extra: &Value) -> BusRequest {
    let mut v = json!({ "id": "r1", "target": target, "prompt": "Review src/a.ts" });
    if let Some(f) = from {
        v["from"] = json!(f);
    }
    for (k, val) in extra.as_object().into_iter().flatten() {
        v[k] = val.clone();
    }
    parse_bus("r1", &v.to_string()).unwrap()
}

async fn ask(bus: &Bus, fake: &Fake, req: BusRequest) -> Reply {
    bus.handle(fake, &req).await
}

fn err(r: &Reply) -> &str {
    assert!(!r.ok, "{r:?}");
    r.error.as_deref().unwrap()
}

fn tmp() -> tempfile::TempDir {
    tempfile::tempdir().unwrap()
}

// ----------------------------------------------------------------------------- the contract

#[test]
fn the_frozen_requests_parse_and_the_replies_have_the_frozen_shape() {
    let f = fixture();
    let r = &f["requests"];
    let agent = parse_bus("00000000-0000-4000-8000-000000000003", &r["agent"].to_string()).unwrap();
    assert_eq!((agent.target.clone(), agent.mode, agent.from.as_deref()), (Target::Agent(DriverKind::Codex), Mode::Review, Some("run-token")));
    let image = parse_bus("00000000-0000-4000-8000-000000000004", &r["image"].to_string()).unwrap();
    assert_eq!((image.target.clone(), image.ratio.as_deref()), (Target::Image("gemini".into()), Some("16:9")));
    let chat = parse_bus("00000000-0000-4000-8000-000000000005", &r["chat"].to_string()).unwrap();
    assert_eq!((chat.target.clone(), chat.title.as_str()), (Target::Chat, "Half way"));
    // The seat shapes are not bus requests; the old one keeps parsing as a seat request, with or without `from`.
    for key in ["seat_old", "seat"] {
        let text = r[key].to_string();
        assert!(!is_bus_text(&text), "{key}");
        let id = r[key]["id"].as_str().unwrap();
        let seat = crate::door::parse_request(id, &text, &["chatgpt".to_owned()]).unwrap();
        assert_eq!(seat.from.as_deref(), r[key]["from"].as_str());
    }
    assert!(is_bus_text(&r["agent"].to_string()));
    let rep = &f["replies"];
    assert_eq!(serde_json::to_value(Reply::answer("00000000-0000-4000-8000-000000000003", "Looks right.".into())).unwrap(), rep["text"]);
    let mut pic = Reply::answer("00000000-0000-4000-8000-000000000004", "1 picture".into());
    pic.files = Some(vec!["/Users/someone/.kun/machine/bus/image/x/picture.jpg".into()]);
    assert_eq!(serde_json::to_value(pic).unwrap(), rep["image"]);
    let no = Reply::failure("00000000-0000-4000-8000-000000000003", "refused: this is private work, so it stays on Claude");
    assert_eq!(serde_json::to_value(no).unwrap(), rep["refused"]);
    for prefix in f["errors"].as_object().unwrap().keys() {
        assert!(["refused:", "busy:", "login:", "limit:"].contains(&prefix.as_str()));
    }
}

#[test]
fn alive_announces_the_bus_and_targets_list_only_what_is_installed() {
    let f = fixture();
    let alive: Value = serde_json::from_str(&crate::door::alive_text(4242, 1_796_700_000_000)).unwrap();
    assert_eq!(alive, f["alive"]);
    let all: Vec<DriverKind> = AGENTS.iter().map(|(k, _)| *k).collect();
    assert_eq!(targets_json(&all, &IMAGE_SEATS), f["targets"], "everything installed is the contract's example");
    let some = targets_json(&[DriverKind::Claude, DriverKind::Hermes], &[]);
    assert_eq!(some["agents"].as_array().unwrap().len(), 2);
    assert_eq!(some["agents"][1]["modes"], json!(["work"]));
    assert_eq!(some["images"], json!([]));
    let t = tmp();
    let mut fake = Fake::new(t.path());
    fake.installed = vec![DriverKind::Codex];
    fake.images_ready = false;
    write_targets(t.path(), &fake);
    let written: Value = serde_json::from_str(&std::fs::read_to_string(t.path().join("targets.json")).unwrap()).unwrap();
    assert_eq!(written, json!({ "agents": [{ "id": "codex", "name": "Codex", "modes": ["review", "work"] }], "images": [] }));
}

#[test]
fn a_bad_bus_request_is_read_with_a_reason() {
    let why = |v: Value| parse_bus("r1", &v.to_string()).unwrap_err();
    assert!(why(json!({ "id": "r2", "target": "chat", "prompt": "x" })).contains("does not match"));
    assert!(why(json!({ "id": "r1", "target": "agent:grok", "prompt": "x" })).contains("unknown agent"));
    assert!(why(json!({ "id": "r1", "target": "agent:free", "prompt": "x" })).contains("unknown agent"), "the free lane is not a target");
    assert!(why(json!({ "id": "r1", "target": "image:dalle", "prompt": "x" })).contains("picture seat"));
    assert!(why(json!({ "id": "r1", "target": "web", "prompt": "x" })).contains("unknown target"));
    assert!(why(json!({ "id": "r1", "target": "chat", "prompt": " " })).contains("empty"));
    assert!(why(json!({ "id": "r1", "target": "agent:codex", "prompt": "x", "mode": "yolo" })).contains("unknown mode"));
    assert!(why(json!({ "id": "r1", "target": "image:gemini", "prompt": "x", "ratio": "5:7" })).contains("ratio"));
    assert!(why(json!({ "id": "r1", "target": "chat", "prompt": "x".repeat(crate::brainstorm::MAX_PROMPT_BYTES + 1) })).contains("larger"));
    assert_eq!(clean_title("  a\nb\t c  "), "a b c");
    assert_eq!(cap("héllo", 2), "h", "cut on a character boundary");
}

// ----------------------------------------------------------------------------- the rules

#[tokio::test]
async fn rule_1_no_known_run_behind_the_request_is_refused() {
    let t = tmp();
    let (bus, fake) = (Bus::default(), Fake::new(t.path()));
    let got = collect(&bus);
    for target in ["agent:codex", "image:gemini", "chat"] {
        let none = ask(&bus, &fake, request(None, target, &json!({}))).await;
        assert!(err(&none).starts_with("refused:"), "{target} without from");
        let unknown = ask(&bus, &fake, request(Some("not-a-token"), target, &json!({}))).await;
        assert!(err(&unknown).starts_with("refused:"), "{target} with an unknown from");
    }
    assert_eq!(fake.started(), 0);
    assert!(got.lock().unwrap().is_empty(), "no caller, no chat line");
    // A seat request: none is the old request; an unknown one is refused.
    assert!(bus.check_seat(None).is_ok());
    assert!(bus.check_seat(Some("not-a-token")).unwrap_err().starts_with("refused:"));
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    assert!(bus.check_seat(Some(run.token())).is_ok());
    let token = run.token().to_owned();
    drop(run);
    assert!(bus.check_seat(Some(&token)).unwrap_err().starts_with("refused:"), "the run is over");
}

#[tokio::test]
async fn rule_2_private_work_stays_on_claude_with_its_own_sign_in() {
    let t = tmp();
    let (bus, fake) = (Bus::default(), Fake::new(t.path()));
    let got = collect(&bus);
    let private = |route| RunRecord { private: true, route, ..record(DriverKind::Claude) };
    let run = bus.register(private(Brain::Claude)).unwrap();
    let from = run.token().to_owned();
    for target in ["agent:codex", "agent:agy", "agent:opencode", "agent:hermes", "image:gemini"] {
        let r = ask(&bus, &fake, request(Some(&from), target, &json!({ "mode": "work" }))).await;
        assert!(err(&r).starts_with("refused:"), "{target}");
    }
    assert!(bus.check_seat(Some(&from)).unwrap_err().starts_with("refused:"), "a seat is refused");
    assert_eq!(fake.started(), 0);
    // Claude is allowed, and the child is private too.
    let ok = ask(&bus, &fake, request(Some(&from), "agent:claude", &json!({}))).await;
    assert!(ok.ok, "{ok:?}");
    let child_token = fake.jobs.lock().unwrap()[0].env.iter().find(|(k, _)| k == BUS_ENV).map(|(_, v)| v.clone()).unwrap();
    assert!(got.lock().unwrap().iter().any(|r| r.kind == BusKind::Answer && r.private && r.ok));
    // A post is allowed, marked private.
    let post = ask(&bus, &fake, request(Some(&from), "chat", &json!({ "title": "Half way" }))).await;
    assert!(post.ok);
    assert!(got.lock().unwrap().iter().any(|r| r.kind == BusKind::Post && r.private));
    // A private run on a free route is not own Claude: even Claude is refused.
    let free = bus.register(private(Brain::Nvidia)).unwrap();
    let r = ask(&bus, &fake, request(Some(free.token()), "agent:claude", &json!({}))).await;
    assert!(err(&r).starts_with("refused:"));
    // The child was registered private: its record says so.
    let registered_private = {
        let (b2, f2) = (Bus::default(), Fake::new(t.path()));
        let (f2, release) = f2.holding();
        let run = b2.register(private(Brain::Claude)).unwrap();
        let token = run.token().to_owned();
        let b3 = b2.clone();
        let f3 = f2.clone();
        let h = tokio::spawn(async move { ask(&b3, &f3, request(Some(&token), "agent:claude", &json!({}))).await });
        while f2.started() == 0 {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        let child = f2.jobs.lock().unwrap()[0].env[0].1.clone();
        let rec = b2.lookup(&child).map(|(r, _)| r).unwrap();
        release.add_permits(1);
        h.await.unwrap();
        rec.private && rec.depth == 1
    };
    assert!(registered_private);
    let _ = child_token;
}

#[tokio::test]
async fn rule_3_a_called_agent_cannot_call_another_but_may_post_and_ask_a_picture() {
    let t = tmp();
    let (bus, fake) = (Bus::default(), Fake::new(t.path()));
    let got = collect(&bus);
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    let ok = ask(&bus, &fake, request(Some(run.token()), "agent:codex", &json!({ "mode": "work" }))).await;
    assert!(ok.ok, "{ok:?}");
    let job = fake.jobs.lock().unwrap()[0].clone();
    let child_token = job.env[0].1.clone();
    assert_ne!(child_token, run.token(), "a child has its own token");
    // The record is gone with the run; ask again holding the child alive to try its requests.
    let (fake2, release) = Fake::new(t.path()).holding();
    let (b, f, from) = (bus.clone(), fake2.clone(), run.token().to_owned());
    let h = tokio::spawn(async move { ask(&b, &f, request(Some(&from), "agent:codex", &json!({}))).await });
    while fake2.started() == 0 {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    let child = fake2.jobs.lock().unwrap()[0].env[0].1.clone();
    let second_hop = ask(&bus, &fake2, request(Some(&child), "agent:claude", &json!({}))).await;
    assert!(err(&second_hop).contains("cannot call another agent") && second_hop.error.as_deref().unwrap().starts_with("refused:"));
    assert_eq!(fake2.started(), 1);
    let post = ask(&bus, &fake2, request(Some(&child), "chat", &json!({ "title": "t" }))).await;
    assert!(post.ok);
    let posted = got.lock().unwrap().iter().rfind(|r| r.kind == BusKind::Post).cloned().unwrap();
    assert_eq!((posted.job_id.as_str(), posted.from.as_str()), ("chat-1", "codex"), "a child's post maps to the root chat run");
    assert!(bus.check_seat(Some(&child)).is_ok(), "a seat follows the other rules");
    let pic = ask(&bus, &fake, request(Some(&child), "image:gemini", &json!({}))).await;
    assert!(pic.ok, "{pic:?}");
    release.add_permits(1);
    h.await.unwrap();
}

#[tokio::test]
async fn rule_4_two_agent_runs_and_one_picture_at_a_time() {
    let t = tmp();
    let (fake, release) = Fake::new(t.path()).holding();
    let bus = Bus::default();
    let got = collect(&bus);
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    let from = run.token().to_owned();
    let mut handles = Vec::new();
    for target in ["agent:codex", "agent:agy"] {
        let (b, f, from) = (bus.clone(), fake.clone(), from.clone());
        handles.push(tokio::spawn(async move { ask(&b, &f, request(Some(&from), target, &json!({}))).await }));
    }
    while fake.started() < 2 {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    let third = ask(&bus, &fake, request(Some(&from), "agent:opencode", &json!({}))).await;
    assert!(err(&third).starts_with("busy:"));
    assert!(got.lock().unwrap().iter().any(|r| !r.ok && r.text.starts_with("busy:")), "the chat hears of a busy one");
    // One picture at a time.
    let (b, f, fr) = (bus.clone(), fake.clone(), from.clone());
    let pic = tokio::spawn(async move { ask(&b, &f, request(Some(&fr), "image:gemini", &json!({}))).await });
    while fake.images.lock().unwrap().is_empty() {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    let second = ask(&bus, &fake, request(Some(&from), "image:chatgpt", &json!({}))).await;
    assert!(err(&second).starts_with("busy:"));
    let person = bus.person_image(&fake, "p1", "a cat", None, None).await;
    assert!(!person.ok && person.error.unwrap().starts_with("busy:"), "the person's picture shares the limit");
    release.add_permits(3);
    for h in handles {
        assert!(h.await.unwrap().ok);
    }
    assert!(pic.await.unwrap().ok);
    // The slots are free again.
    let again = ask(&bus, &Fake::new(t.path()), request(Some(&from), "agent:opencode", &json!({}))).await;
    assert!(again.ok, "{again:?}");
}

#[tokio::test]
async fn rule_5_a_call_reviews_read_only_unless_work_is_asked_and_allowed() {
    let t = tmp();
    let (bus, fake) = (Bus::default(), Fake::new(t.path()));
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    let from = run.token().to_owned();
    assert!(ask(&bus, &fake, request(Some(&from), "agent:codex", &json!({}))).await.ok);
    assert!(ask(&bus, &fake, request(Some(&from), "agent:codex", &json!({ "mode": "work" }))).await.ok);
    let jobs = fake.jobs.lock().unwrap().clone();
    assert_eq!(jobs[0].permission_mode, PermissionMode::ReadOnly, "the default is a review");
    assert_eq!(jobs[1].permission_mode, PermissionMode::Auto);
    assert!(driver::args_for(&jobs[0]).unwrap().windows(2).any(|w| w == ["--sandbox", "read-only"]));
    // Hermes: work only.
    let hermes = ask(&bus, &fake, request(Some(&from), "agent:hermes", &json!({}))).await;
    assert!(err(&hermes).starts_with("refused:") && hermes.error.as_deref().unwrap().contains("work"));
    assert!(ask(&bus, &fake, request(Some(&from), "agent:hermes", &json!({ "mode": "work" }))).await.ok);
    // A caller in plan mode, or itself a review child, may not ask for work (so it cannot reach hermes).
    for mode in [PermissionMode::Plan, PermissionMode::ReadOnly] {
        let planner = bus.register(RunRecord { mode, ..record(DriverKind::Claude) }).unwrap();
        let r = ask(&bus, &fake, request(Some(planner.token()), "agent:codex", &json!({ "mode": "work" }))).await;
        assert!(err(&r).starts_with("refused:"), "{mode:?}");
        let h = ask(&bus, &fake, request(Some(planner.token()), "agent:hermes", &json!({ "mode": "work" }))).await;
        assert!(!h.ok);
        assert!(ask(&bus, &fake, request(Some(planner.token()), "agent:codex", &json!({}))).await.ok, "a review is fine");
    }
}

#[tokio::test]
async fn rule_6_a_profile_that_fixes_the_agent_fixes_who_may_be_called() {
    let t = tmp();
    let (bus, fake) = (Bus::default(), Fake::new(t.path()));
    let run = bus.register(RunRecord { locked: Some(DriverKind::Codex), ..record(DriverKind::Codex) }).unwrap();
    let from = run.token().to_owned();
    let r = ask(&bus, &fake, request(Some(&from), "agent:claude", &json!({}))).await;
    assert!(err(&r).starts_with("refused:") && r.error.as_deref().unwrap().contains("codex"));
    assert!(ask(&bus, &fake, request(Some(&from), "agent:codex", &json!({}))).await.ok, "the fixed agent itself may be called");
    // Codex and Hermes children are allowed.
    let free = bus.register(record(DriverKind::Claude)).unwrap();
    assert!(ask(&bus, &fake, request(Some(free.token()), "agent:hermes", &json!({ "mode": "work" }))).await.ok);
}

#[test]
fn judge_is_the_whole_table() {
    let rec = record(DriverKind::Claude);
    let ok = |r: &RunRecord, t: Target, m: Mode| judge(Some(r), &t, m).is_ok();
    assert!(ok(&rec, Target::Agent(DriverKind::Agy), Mode::Review));
    assert!(!ok(&RunRecord { depth: 1, ..rec.clone() }, Target::Agent(DriverKind::Agy), Mode::Review));
    assert!(ok(&RunRecord { depth: 1, ..rec.clone() }, Target::Chat, Mode::Review));
    assert!(ok(&RunRecord { depth: 1, ..rec.clone() }, Target::Image("gemini".into()), Mode::Review));
    assert!(!ok(&rec, Target::Image(HUB_SEAT.into()), Mode::Review), "agents never spend on the paid seat");
    assert!(judge(None, &Target::Chat, Mode::Review).is_err());
    // Free-route Claude children and callers are not special for non-private work.
    assert!(ok(&RunRecord { route: Brain::Nvidia, ..rec }, Target::Agent(DriverKind::Codex), Mode::Work));
}

// ----------------------------------------------------------------------------- what a child is

#[tokio::test]
async fn a_child_runs_in_the_callers_folder_fresh_with_only_its_token() {
    let t = tmp();
    let (bus, fake) = (Bus::default(), Fake::new(t.path()));
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    // A claimed depth, private or cwd in the request changes nothing.
    let mut v = json!({ "id": "r1", "target": "agent:claude", "prompt": "hi", "from": run.token(), "depth": 0, "private": true, "cwd": "/etc", "extra_args": ["--model", "x"], "env": [["A", "b"]], "session": "s-1", "model": "opus" });
    v["mode"] = json!("review");
    let req = parse_bus("r1", &v.to_string()).unwrap();
    assert!(bus.handle(&fake, &req).await.ok);
    let job = fake.jobs.lock().unwrap()[0].clone();
    assert_eq!(job.cwd, "/work/here");
    assert!(job.session.is_none() && job.extra_args.is_empty() && job.seat.is_none());
    assert_eq!(job.timeout_secs, Some(900));
    assert_eq!(job.env.len(), 1);
    assert_eq!(job.env[0].0, BUS_ENV);
    assert_eq!(job.env[0].1.len(), 32, "128 bits as hex");
    assert!(job.env[0].1.chars().all(|c| c.is_ascii_hexdigit()));
    assert_eq!(job.permission_mode, PermissionMode::ReadOnly, "the claimed fields did not make it a work run");
    // The claimed `private` did not change the chat line either.
    let got = collect(&bus);
    assert!(bus.handle(&fake, &req).await.ok);
    assert!(got.lock().unwrap().iter().all(|r| !r.private));
}

#[tokio::test]
async fn a_called_claude_keeps_the_workspace_deny_rules_whoever_calls_it() {
    let t = tmp();
    let (bus, fake) = (Bus::default(), Fake::new(t.path()));
    let ctx = CallerCtx { private: false, locked: None, route: Brain::Claude, root_job: "j1".into(), workspace: Some(("/ws".into(), "/ws/settings.json".into())) };
    let chat = |driver, cwd: &str| Job { job_id: "j1".into(), driver, prompt: "x".into(), cwd: cwd.into(), session: None, timeout_secs: None, extra_args: Vec::new(), env: Vec::new(), permission_mode: PermissionMode::Auto, seat: None, thread: None };
    // In a repo's clone the chat's own Claude has no settings file either.
    let (_, clone) = bus.attach(&chat(DriverKind::Claude, "/repos/kun"), &ctx);
    assert!(ask(&bus, &fake, request(Some(clone.as_ref().unwrap().token()), "agent:claude", &json!({}))).await.ok);
    assert_eq!(fake.jobs.lock().unwrap()[0].extra_args, Vec::<String>::new());
    for caller in [DriverKind::Claude, DriverKind::Codex] {
        let (_, run) = bus.attach(&chat(caller, "/ws"), &ctx);
        let run = run.unwrap();
        for target in ["agent:claude", "agent:codex"] {
            for mode in ["review", "work"] {
                assert!(ask(&bus, &fake, request(Some(run.token()), target, &json!({ "mode": mode }))).await.ok);
                let job = fake.jobs.lock().unwrap().last().cloned().unwrap();
                let want: &[&str] = if target == "agent:claude" { &["--settings", "/ws/settings.json"] } else { &[] };
                assert_eq!(job.extra_args, want, "{target} {mode}");
            }
        }
    }
}

#[tokio::test]
async fn the_reply_is_the_final_text_capped_with_sign_in_and_limit_mapped() {
    let t = tmp();
    let (bus, fake) = (Bus::default(), Fake::new(t.path()));
    let got = collect(&bus);
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    let from = run.token().to_owned();
    *fake.events.lock().unwrap() = vec![Event::Done { session: None, ok: true, result: Some("é".repeat(40_000)) }];
    let big = ask(&bus, &fake, request(Some(&from), "agent:codex", &json!({}))).await;
    let text = big.text.unwrap();
    assert!(text.len() <= REPLY_MAX && text.len() >= REPLY_MAX - 1 && text.chars().all(|c| c == 'é'));
    let shown = got.lock().unwrap().last().cloned().unwrap();
    assert!(shown.text.len() <= EVENT_TEXT_MAX && shown.kind == BusKind::Answer && shown.from == "codex" && shown.job_id == "chat-1");
    *fake.events.lock().unwrap() = vec![Event::Done { session: None, ok: false, result: Some("Not logged in · Please run /login".into()) }];
    let login = ask(&bus, &fake, request(Some(&from), "agent:claude", &json!({}))).await;
    assert!(err(&login).starts_with("login:"));
    *fake.events.lock().unwrap() = vec![Event::Error { message: "You've hit your limit · resets 9pm (Asia/Riyadh)".into() }];
    let limit = ask(&bus, &fake, request(Some(&from), "agent:claude", &json!({}))).await;
    assert!(err(&limit).starts_with("limit:") && limit.error.unwrap().contains("9pm"));
    *fake.events.lock().unwrap() = vec![Event::Error { message: "boom".into() }];
    let other = ask(&bus, &fake, request(Some(&from), "agent:codex", &json!({}))).await;
    assert_eq!(err(&other), "boom");
    assert!(got.lock().unwrap().last().is_some_and(|r| !r.ok && r.text == "boom"), "a failed one reaches the chat with the error as its text");
    *fake.events.lock().unwrap() = vec![Event::Done { session: None, ok: false, result: None }];
    let silent = ask(&bus, &fake, request(Some(&from), "agent:codex", &json!({}))).await;
    assert!(err(&silent).starts_with("Codex stopped without an answer"));
    *fake.events.lock().unwrap() = vec![Event::Done { session: None, ok: false, result: Some("Eligibility check failed: Verify your account to continue.".into()) }];
    let verify = ask(&bus, &fake, request(Some(&from), "agent:agy", &json!({}))).await;
    assert!(err(&verify).starts_with("login: Antigravity"));
    let mut missing = Fake::new(t.path());
    missing.installed = vec![];
    let none = ask(&bus, &missing, request(Some(&from), "agent:codex", &json!({}))).await;
    assert!(err(&none).contains("not installed"));
}

#[tokio::test]
async fn a_post_only_displays_and_a_token_never_appears_in_what_is_sent() {
    let t = tmp();
    let (bus, fake) = (Bus::default(), Fake::new(t.path()));
    let got = collect(&bus);
    let run = bus.register(record(DriverKind::Codex)).unwrap();
    let r = ask(&bus, &fake, request(Some(run.token()), "chat", &json!({ "title": "  Half\nway ", "prompt": "Two of four files are done." }))).await;
    assert!(r.ok);
    assert_eq!(fake.started(), 0, "a post starts nothing");
    let seen = got.lock().unwrap().clone();
    assert_eq!(seen.len(), 1);
    assert_eq!((seen[0].kind, seen[0].title.as_str(), seen[0].from.as_str()), (BusKind::Post, "Half way", "codex"));
    let all = format!("{seen:?}{r:?}");
    assert!(!all.contains(run.token()));
    // No chat to show it in.
    let quiet = Bus::default();
    let r = ask(&quiet, &fake, request(None, "chat", &json!({}))).await;
    assert!(!r.ok);
}

// ----------------------------------------------------------------------------- the token's life, and cancel

#[tokio::test]
async fn the_token_goes_when_the_process_ends_and_attach_skips_a_web_seat() {
    let bus = Bus::default();
    let job = Job { job_id: "j1".into(), driver: DriverKind::Claude, prompt: "hi".into(), cwd: "/w".into(), session: None, timeout_secs: None, extra_args: vec![], env: vec![("A".into(), "b".into())], permission_mode: PermissionMode::Plan, seat: None, thread: None };
    let ctx = CallerCtx { private: true, locked: Some(DriverKind::Claude), route: Brain::Claude, root_job: "j1".into(), workspace: None };
    let (with, guard) = bus.attach(&job, &ctx);
    let guard = guard.unwrap();
    assert_eq!(bus.registered(), 1);
    assert_eq!(with.env.len(), 2);
    assert_eq!(with.env[1], (BUS_ENV.to_owned(), guard.token().to_owned()));
    let rec = bus.lookup(guard.token()).unwrap().0;
    assert!(rec.private && rec.mode == PermissionMode::Plan && rec.cwd == "/w" && rec.depth == 0 && rec.locked == Some(DriverKind::Claude));
    let token = guard.token().to_owned();
    let (second, g2) = bus.attach(&job, &ctx);
    assert_ne!(second.env[1].1, token, "a fresh token per process");
    drop(g2);
    drop(guard);
    assert_eq!(bus.registered(), 0);
    assert!(bus.lookup(&token).is_none());
    let seat = Job { driver: DriverKind::Web, seat: Some("chatgpt".into()), ..job };
    let (same, none) = bus.attach(&seat, &ctx);
    assert!(none.is_none() && same.env.len() == 1 && bus.registered() == 0);
}

#[tokio::test]
async fn when_the_caller_ends_its_children_are_cancelled_and_answered_interrupted() {
    let t = tmp();
    let (fake, _never) = Fake::new(t.path()).holding();
    let bus = Bus::default();
    let got = collect(&bus);
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    let from = run.token().to_owned();
    let (b, f) = (bus.clone(), fake.clone());
    let child = tokio::spawn(async move { ask(&b, &f, request(Some(&from), "agent:codex", &json!({}))).await });
    let (b, f, from) = (bus.clone(), fake.clone(), run.token().to_owned());
    let pic = tokio::spawn(async move { ask(&b, &f, request(Some(&from), "image:gemini", &json!({}))).await });
    while fake.started() == 0 || fake.images.lock().unwrap().is_empty() {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    assert_eq!(bus.registered(), 2, "the caller and its child");
    drop(run); // the process ended, or the person pressed stop
    for h in [child, pic] {
        let r = tokio::time::timeout(Duration::from_secs(5), h).await.unwrap().unwrap();
        assert_eq!(err(&r), "interrupted");
    }
    assert_eq!(fake.dropped.load(Ordering::SeqCst), 1, "the agent's run was dropped, which kills its process");
    assert_eq!(bus.registered(), 0, "no token is left");
    assert!(got.lock().unwrap().is_empty(), "an interrupted request is not shown");
    // Its slots are free.
    let fresh = Fake::new(t.path());
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    assert!(ask(&bus, &fresh, request(Some(run.token()), "agent:codex", &json!({}))).await.ok);
}

#[cfg(unix)]
#[tokio::test]
async fn a_cancelled_picture_script_leaves_no_process_behind() {
    use std::os::unix::fs::PermissionsExt as _;
    let t = tmp();
    let script = t.path().join("fake-node.sh");
    // Like image.mjs: a parent that starts a grandchild and waits for it.
    std::fs::write(&script, "#!/bin/sh\ncat > /dev/null\nsleep 300 &\necho $! > \"$1\"\necho $$ > \"$1.parent\"\nwait\n").unwrap();
    std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
    let pidfile = t.path().join("pids");
    let mut cmd = Command::new(&script);
    cmd.arg(&pidfile);
    let task = tokio::spawn(async move { run_script(cmd, "a prompt", Duration::from_mins(1)).await });
    let parent = t.path().join("pids.parent");
    for _ in 0..200 {
        if parent.exists() && std::fs::read_to_string(&pidfile).is_ok_and(|s| !s.trim().is_empty()) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    let pids: Vec<String> = [&pidfile, &parent].iter().map(|p| std::fs::read_to_string(p).unwrap().trim().to_owned()).collect();
    let alive = |pid: &str| std::process::Command::new("kill").args(["-0", pid]).stderr(Stdio::null()).status().unwrap().success();
    assert!(pids.iter().all(|p| alive(p)));
    task.abort();
    let _ = task.await;
    for _ in 0..100 {
        if pids.iter().all(|p| !alive(p)) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    assert!(pids.iter().all(|p| !alive(p)), "both the script and the process it started are gone");
}

#[cfg(unix)]
#[tokio::test]
async fn a_script_that_finishes_gives_its_output_and_one_that_runs_over_is_killed() {
    let sh = |body: &str| {
        let mut c = Command::new("/bin/sh");
        c.args(["-c", body]);
        c
    };
    let out = run_script(sh("read x; echo noise; echo \"{\\\"ok\\\":true,\\\"file\\\":\\\"/a/b.png\\\",\\\"seat\\\":\\\"$x\\\"}\""), "gemini\n", Duration::from_secs(10)).await.unwrap();
    assert_eq!(out.code, Some(0));
    assert_eq!(parse_image_stdout(&out.stdout, out.code), ImageOutcome { file: Some(PathBuf::from("/a/b.png")), error: None });
    let slow = run_script(sh("sleep 30"), "x", Duration::from_millis(100)).await.unwrap_err();
    assert!(slow.contains("longer than"));
}

#[test]
fn the_picture_scripts_last_line_is_its_answer() {
    let bad = parse_image_stdout("{\"event\":1}\n{\"ok\":false,\"error\":\"login: gemini needs a sign-in in the vault Chrome\\nmore\",\"seat\":\"gemini\"}\n", Some(75));
    assert_eq!(bad.error.as_deref(), Some("login: gemini needs a sign-in in the vault Chrome"));
    assert!(parse_image_stdout("nothing", Some(1)).error.unwrap().contains("not made"));
    assert!(parse_image_stdout("{\"ok\":true}", Some(0)).file.is_none(), "ok without a file is not a picture");
}

// ----------------------------------------------------------------------------- pictures and paths

#[tokio::test]
async fn a_picture_reply_has_its_file_and_a_file_outside_its_folder_is_refused() {
    let t = tmp();
    let (bus, fake) = (Bus::default(), Fake::new(&t.path().join("image")));
    let got = collect(&bus);
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    let from = run.token().to_owned();
    let r = ask(&bus, &fake, request(Some(&from), "image:gemini", &json!({ "ratio": "16:9" }))).await;
    assert!(r.ok, "{r:?}");
    assert_eq!(r.text.as_deref(), Some("1 picture"));
    let file = PathBuf::from(&r.files.as_ref().unwrap()[0]);
    assert!(file.starts_with(t.path().join("image").canonicalize().unwrap().join("r1")) && file.is_file());
    let job = fake.images.lock().unwrap()[0].clone();
    assert_eq!((job.seat.as_str(), job.ratio.as_deref()), ("gemini", Some("16:9")));
    let shown = got.lock().unwrap().last().cloned().unwrap();
    assert_eq!((shown.kind, shown.from.as_str(), shown.files.len(), shown.ok), (BusKind::Image, "gemini", 1, true));
    // A file the script names outside the folder, by absolute path or by `..`, is not used.
    let outside = t.path().join("secret.png");
    std::fs::write(&outside, b"x").unwrap();
    for sneaky in [outside.clone(), t.path().join("image/r1/../../secret.png")] {
        *fake.image_file.lock().unwrap() = Some(sneaky);
        let r = ask(&bus, &fake, request(Some(&from), "image:gemini", &json!({}))).await;
        assert!(err(&r).contains("not inside"), "{r:?}");
    }
    // The script's own error comes through as it is.
    *fake.image_error.lock().unwrap() = Some("limit: gemini reached its limit".into());
    assert!(err(&ask(&bus, &fake, request(Some(&from), "image:gemini", &json!({}))).await).starts_with("limit:"));
    // Not available here.
    let mut none = Fake::new(t.path());
    none.images_ready = false;
    assert!(err(&ask(&bus, &none, request(Some(&from), "image:gemini", &json!({}))).await).contains("not available"));
}

#[cfg(unix)]
#[test]
fn a_link_out_of_the_folder_is_not_inside() {
    let t = tmp();
    let (root, other) = (t.path().join("root"), t.path().join("other"));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::create_dir_all(&other).unwrap();
    std::fs::write(other.join("a.png"), b"x").unwrap();
    std::os::unix::fs::symlink(other.join("a.png"), root.join("link.png")).unwrap();
    assert!(inside(&root, &root.join("link.png")).is_none());
}

#[test]
fn bus_picture_reads_only_small_pictures_under_its_folder() {
    let t = tmp();
    let root = t.path().join("bus/image");
    std::fs::create_dir_all(root.join("x")).unwrap();
    let png = root.join("x/p.PNG");
    std::fs::write(&png, b"abc").unwrap();
    let url = picture_data_url(&root, png.to_str().unwrap()).unwrap();
    assert_eq!(url, "data:image/png;base64,YWJj");
    for (name, mime) in [("a.jpg", "image/jpeg"), ("a.jpeg", "image/jpeg"), ("a.webp", "image/webp")] {
        std::fs::write(root.join(name), b"abc").unwrap();
        assert!(picture_data_url(&root, root.join(name).to_str().unwrap()).unwrap().starts_with(&format!("data:{mime};base64,")));
    }
    std::fs::write(root.join("a.gif"), b"abc").unwrap();
    std::fs::write(root.join("notes.txt"), b"abc").unwrap();
    std::fs::write(t.path().join("outside.png"), b"abc").unwrap();
    for bad in [root.join("a.gif"), root.join("notes.txt"), t.path().join("outside.png"), root.join("../../outside.png"), root.join("missing.png"), root.join("x")] {
        assert!(picture_data_url(&root, bad.to_str().unwrap()).is_none(), "{bad:?}");
    }
    assert!(picture_data_url(&root, "").is_none());
    let big = root.join("big.png");
    let f = std::fs::File::create(&big).unwrap();
    f.set_len(PICTURE_MAX + 1).unwrap();
    assert!(picture_data_url(&root, big.to_str().unwrap()).is_none(), "over 12 MB");
}

#[tokio::test]
async fn the_persons_own_picture_checks_its_input_stops_and_never_emits() {
    let t = tmp();
    let (fake, release) = Fake::new(t.path()).holding();
    let bus = Bus::default();
    let got = collect(&bus);
    assert!(bus.person_image(&fake, "p1", "x", Some("dalle"), None).await.error.unwrap().contains("seat"));
    assert!(bus.person_image(&fake, "p1", "x", None, Some("5:7")).await.error.unwrap().contains("ratio"));
    assert!(bus.person_image(&fake, "p1", " ", None, None).await.error.unwrap().contains("prompt"));
    assert!(bus.person_image(&fake, "../p", "x", None, None).await.error.unwrap().contains("job id"));
    let (b, f) = (bus.clone(), fake.clone());
    let h = tokio::spawn(async move { b.person_image(&f, "p1", "a desk", Some("chatgpt"), Some("1:1")).await });
    while fake.images.lock().unwrap().is_empty() {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    assert!(bus.stop_picture("p1"));
    let stopped = h.await.unwrap();
    assert!(!stopped.ok && stopped.error.as_deref() == Some("stopped") && stopped.seat == "chatgpt");
    assert!(!bus.stop_picture("p1"), "nothing to stop now");
    release.add_permits(1);
    let done = bus.person_image(&fake, "p2", "a desk", None, None).await;
    assert!(done.ok && done.seat == "gemini" && done.file.is_some(), "{done:?}");
    assert!(got.lock().unwrap().is_empty(), "no bus://result");
    let mut off = Fake::new(t.path());
    off.images_ready = false;
    assert!(!bus.person_image(&off, "p3", "x", None, None).await.ok);
}

// ----------------------------------------------------------------------------- the door's files

fn drop_file(dir: &Path, id: &str, body: &Value) {
    std::fs::write(dir.join("in").join(format!("{id}.json")), body.to_string()).unwrap();
}

#[tokio::test]
async fn a_bus_request_is_never_held_by_a_busy_seat_nor_a_seat_by_the_bus() {
    let t = tmp();
    let dir = t.path();
    ensure_dirs(dir).unwrap();
    let seats = vec!["bustest".to_owned()];
    drop_file(dir, "s1", &json!({ "id": "s1", "seat": "bustest", "prompt": "one" }));
    std::thread::sleep(Duration::from_millis(15));
    drop_file(dir, "s2", &json!({ "id": "s2", "seat": "bustest", "prompt": "two" }));
    std::thread::sleep(Duration::from_millis(15));
    drop_file(dir, "b1", &json!({ "id": "b1", "target": "chat", "prompt": "hello", "from": "x" }));
    drop_file(dir, "b2", &json!({ "id": "b2", "target": "agent:nobody", "prompt": "hello" }));
    // The old scan does not touch bus requests.
    let only_seats = crate::door::take_requests(dir, &seats);
    assert_eq!(only_seats.len(), 1);
    assert!(dir.join("in/b1.json").exists());
    // The next pass: the seat is busy (s1), s2 waits, the bus requests go.
    let taken = take_work(dir, &seats);
    let ids: Vec<String> = taken.iter().map(|w| match w { Work::Seat(r) => r.id.clone(), Work::Bus(b) => b.id.clone() }).collect();
    assert_eq!(ids, ["b1"], "the busy seat holds s2 only");
    assert!(dir.join("in/s2.json").exists());
    let bad: Value = serde_json::from_str(&std::fs::read_to_string(dir.join("out/b2.json")).unwrap()).unwrap();
    assert_eq!(bad["ok"], false);
    assert!(bad["error"].as_str().unwrap().contains("unknown agent"));
    crate::door::serve::running().remove("bustest");
}

#[tokio::test]
async fn a_served_bus_request_leaves_its_answer_and_its_work_file_goes() {
    let t = tmp();
    let dir = t.path().join("door");
    ensure_dirs(&dir).unwrap();
    let (bus, fake) = (Bus::default(), Fake::new(&t.path().join("img")));
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    let req = request(Some(run.token()), "agent:codex", &json!({}));
    std::fs::write(dir.join("work/r1.json"), "{}").unwrap();
    bus.serve_bus(&dir, &fake, req).await;
    let out: Value = serde_json::from_str(&std::fs::read_to_string(dir.join("out/r1.json")).unwrap()).unwrap();
    assert_eq!(out, json!({ "id": "r1", "ok": true, "text": "Looks right." }));
    assert!(!dir.join("work/r1.json").exists());
}

/// A runner whose agents are signed out or at their limit.
struct Signed {
    inner: Fake,
    blocked: Vec<(DriverKind, String)>,
}

impl Runner for Signed {
    fn available(&self, kind: DriverKind) -> bool {
        self.inner.available(kind)
    }

    fn blocked(&self, kind: DriverKind) -> Option<String> {
        self.blocked.iter().find(|(k, _)| *k == kind).map(|(_, why)| why.clone())
    }

    fn images_ready(&self) -> bool {
        self.inner.images_ready()
    }

    async fn hub_ready(&self) -> bool {
        self.inner.hub_ready().await
    }

    fn image_root(&self) -> Option<PathBuf> {
        self.inner.image_root()
    }

    async fn agent(&self, job: &Job) -> Vec<Event> {
        self.inner.agent(job).await
    }

    async fn image(&self, job: &ImageJob) -> ImageOutcome {
        self.inner.image(job).await
    }
}

#[tokio::test]
async fn an_agent_that_is_not_ready_is_not_offered_and_not_started() {
    let t = tmp();
    let runner = Signed {
        inner: Fake::new(t.path()),
        blocked: vec![(DriverKind::Codex, "login: Codex needs a sign-in".to_owned()), (DriverKind::Opencode, "limit: OpenCode reached its usage limit (resets 9pm)".to_owned())],
    };
    write_targets(t.path(), &runner);
    let written: Value = serde_json::from_str(&std::fs::read_to_string(t.path().join("targets.json")).unwrap()).unwrap();
    let ids: Vec<&str> = written["agents"].as_array().unwrap().iter().map(|a| a["id"].as_str().unwrap()).collect();
    assert!(!ids.contains(&"codex") && !ids.contains(&"opencode"), "{ids:?}");
    assert!(ids.contains(&"claude"));
    assert_eq!(written["images"].as_array().unwrap().len(), 2, "picture seats are still listed");

    let bus = Bus::default();
    let run = bus.register(record(DriverKind::Claude)).unwrap();
    let from = run.token().to_owned();
    let refused = bus.handle(&runner, &request(Some(&from), "agent:codex", &json!({}))).await;
    assert_eq!(err(&refused), "login: Codex needs a sign-in");
    let limited = bus.handle(&runner, &request(Some(&from), "agent:opencode", &json!({}))).await;
    assert!(err(&limited).starts_with("limit: OpenCode"));
    assert_eq!(runner.inner.started(), 0, "neither was started");
    let fine = bus.handle(&runner, &request(Some(&from), "agent:claude", &json!({}))).await;
    assert!(fine.ok, "{fine:?}");
    assert_eq!(runner.inner.started(), 1);
}

#[tokio::test]
async fn the_paid_seat_draws_only_for_the_person_and_only_when_signed_in() {
    let t = tmp();
    let (bus, mut fake) = (Bus::default(), Fake::new(&t.path().join("image")));
    let refused = parse_bus("r1", &json!({ "id": "r1", "target": "image:openrouter", "prompt": "x" }).to_string()).unwrap_err();
    assert!(refused.starts_with("refused:") && refused.contains("team money"), "{refused}");
    let signed_out = bus.person_image(&fake, "p1", "a cat", Some(HUB_SEAT), None).await;
    assert!(signed_out.error.unwrap().contains("sign in to Kun"));
    // Windows: no web seat, so a picture that names none goes to the paid one.
    fake.images_ready = false;
    fake.hub = true;
    let drawn = bus.person_image(&fake, "p2", "a cat", None, None).await;
    assert_eq!((drawn.ok, drawn.seat.as_str()), (true, HUB_SEAT));
    // A Mac keeps its web seat first, signed in to kun or not.
    fake.images_ready = true;
    assert_eq!(bus.person_image(&fake, "p3", "a cat", None, None).await.seat, "gemini");
    write_targets(t.path(), &fake);
    assert!(!std::fs::read_to_string(t.path().join("targets.json")).unwrap().contains(HUB_SEAT));
}
