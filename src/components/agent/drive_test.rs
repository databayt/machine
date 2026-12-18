//! `DriverKind::Native` through `driver::run`'s in-process runner, against the scripted model: the events, the
//! modes, a job's own environment, the stop and the timeout. Unix only for the shell ones.

use std::{
    path::Path,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use serde_json::json;

use super::{
    drive::{drive, mode_for},
    fake::{Fake, text_turn, tool_turn},
    model::{Block, ResultBlock, Role},
    policy::Mode,
    route::Resolved,
};
use crate::driver::{DriverError, DriverKind, Event, Job, PermissionMode};

fn job(cwd: &Path, prompt: &str) -> Job {
    Job {
        job_id: "native-test".into(),
        driver: DriverKind::Native,
        prompt: prompt.into(),
        cwd: cwd.display().to_string(),
        session: None,
        timeout_secs: None,
        extra_args: Vec::new(),
        env: Vec::new(),
        permission_mode: PermissionMode::Auto,
        seat: None,
        thread: None,
    }
}

fn model(fake: &Arc<Fake>) -> Resolved {
    Resolved { wire: fake.clone(), model: "fake".into(), window: 128_000 }
}

/// Runs a job on the scripted model with a bare home (no settings, no hooks) and a session folder of its own.
async fn go(j: &Job, fake: &Arc<Fake>, dir: &Path) -> (Result<(), DriverError>, Vec<Event>) {
    let events = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&events);
    let r = drive(j, move |e| sink.lock().unwrap().push(e), Ok(model(fake)), &dir.join("sessions"), Some(dir.join("home"))).await;
    let got = events.lock().unwrap().clone();
    (r, got)
}

fn kinds(events: &[Event]) -> Vec<&'static str> {
    events
        .iter()
        .map(|e| match e {
            Event::Started { .. } => "started",
            Event::Init { .. } => "init",
            Event::Text { .. } => "text",
            Event::Tool { .. } => "tool",
            Event::ToolResult { .. } => "result",
            Event::Usage { .. } => "usage",
            Event::Done { .. } => "done",
            Event::Error { .. } | Event::Blocked { .. } => "error",
            Event::Delta { .. } | Event::Route { .. } | Event::Fallback { .. } => "other",
        })
        .collect()
}

/// The text of every tool result the model was shown in its last request.
fn results_seen(fake: &Fake) -> Vec<(String, bool)> {
    let reqs = fake.requests.lock().unwrap();
    let last = reqs.last().expect("a request");
    last.messages
        .iter()
        .filter(|m| m.role == Role::User)
        .flat_map(|m| m.content.iter())
        .filter_map(|b| match b {
            Block::ToolResult { content, is_error, .. } => Some((content.iter().filter_map(|c| if let ResultBlock::Text { text } = c { Some(text.as_str()) } else { None }).collect::<Vec<_>>().join("\n"), *is_error)),
            _ => None,
        })
        .collect()
}

#[tokio::test]
async fn a_native_run_emits_the_usual_driver_events() {
    let dir = tempfile::tempdir().unwrap();
    let fake = Arc::new(Fake::new(vec![tool_turn(&[("t1", "bash", json!({"command": "echo hi"}))], 100), text_turn("all done", 200)]));
    let (r, events) = go(&job(dir.path(), "say hi"), &fake, dir.path()).await;
    assert!(r.is_ok());
    assert_eq!(kinds(&events), ["started", "init", "tool", "result", "text", "usage", "done"], "{events:?}");
    assert!(matches!(&events[0], Event::Started { session } if !session.is_empty()));
    assert!(matches!(&events[2], Event::Tool { name, summary, .. } if name == "bash" && summary.as_deref() == Some("echo hi")));
    assert!(matches!(&events[5], Event::Usage { turns: Some(2), output_tokens: Some(10), .. }));
    assert!(matches!(events.last(), Some(Event::Done { ok: true, result: Some(t), session: Some(_) }) if t == "all done"));
    assert!(results_seen(&fake)[0].0.contains("hi"));
}

#[tokio::test]
async fn a_session_resumes_with_its_earlier_turns() {
    let dir = tempfile::tempdir().unwrap();
    let first = Arc::new(Fake::new(vec![text_turn("one", 10)]));
    let (_, events) = go(&job(dir.path(), "first"), &first, dir.path()).await;
    let Some(Event::Started { session }) = events.first().cloned() else { panic!("{events:?}") };
    let second = Arc::new(Fake::new(vec![text_turn("two", 10)]));
    let mut j = job(dir.path(), "second");
    j.session = Some(session.clone());
    let (_, events) = go(&j, &second, dir.path()).await;
    assert!(matches!(events.first(), Some(Event::Started { session: s }) if *s == session));
    assert_eq!(second.requests.lock().unwrap()[0].messages.len(), 3, "first prompt, first answer, second prompt");
}

#[tokio::test]
async fn a_missing_route_is_an_error_event_not_a_panic() {
    let dir = tempfile::tempdir().unwrap();
    let events = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&events);
    let r = drive(&job(dir.path(), "x"), move |e| sink.lock().unwrap().push(e), Err("no OMNIROUTE_API_KEY".into()), dir.path(), None).await;
    assert!(r.is_ok());
    assert_eq!(*events.lock().unwrap(), [Event::Error { message: "no OMNIROUTE_API_KEY".into() }]);
}

#[tokio::test]
async fn a_bad_job_is_refused_before_anything_runs() {
    let dir = tempfile::tempdir().unwrap();
    let fake = Arc::new(Fake::new(Vec::new()));
    for bad in [job(dir.path(), "  "), Job { session: Some("../x".into()), ..job(dir.path(), "x") }, Job { cwd: "/no/such/folder".into(), ..job(dir.path(), "x") }, Job { extra_args: vec!["--add-dir".into(), "/tmp".into()], ..job(dir.path(), "x") }] {
        let (r, events) = go(&bad, &fake, dir.path()).await;
        assert!(matches!(r, Err(DriverError::Invalid(_))), "{r:?}");
        assert_eq!(events, []);
    }
    assert_eq!(fake.calls(), 0);
}

#[test]
fn modes_follow_the_permission_flag_grouping() {
    for p in [PermissionMode::Auto, PermissionMode::Plan, PermissionMode::ReadOnly] {
        assert_eq!(mode_for(p) == Mode::Plan, p.flag() == "plan", "{p:?}");
    }
    assert_eq!(mode_for(PermissionMode::Auto), Mode::Auto);
}

#[tokio::test]
async fn plan_and_read_only_runs_cannot_run_the_shell() {
    let dir = tempfile::tempdir().unwrap();
    for p in [PermissionMode::Plan, PermissionMode::ReadOnly] {
        let fake = Arc::new(Fake::new(vec![tool_turn(&[("t1", "bash", json!({"command": "touch should-not-exist"}))], 10), text_turn("ok", 10)]));
        let mut j = job(dir.path(), "x");
        j.permission_mode = p;
        let (r, _) = go(&j, &fake, dir.path()).await;
        assert!(r.is_ok());
        let seen = results_seen(&fake);
        assert!(seen[0].1 && !dir.path().join("should-not-exist").exists(), "{p:?}: {seen:?}");
    }
}

#[cfg(unix)]
mod shell {
    use super::*;

    fn alive(pid: &str) -> bool {
        std::process::Command::new("kill").args(["-0", pid]).stderr(std::process::Stdio::null()).status().is_ok_and(|s| s.success())
    }

    async fn gone(pid: &str) -> bool {
        for _ in 0..80 {
            if !alive(pid) {
                return true;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        false
    }

    async fn pid_in(file: &Path) -> String {
        for _ in 0..200 {
            if let Ok(t) = std::fs::read_to_string(file)
                && t.ends_with('\n')
            {
                return t.trim().to_owned();
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        panic!("{} was never written", file.display());
    }

    #[tokio::test]
    async fn a_jobs_own_env_reaches_the_shell_and_never_the_process() {
        let dir = tempfile::tempdir().unwrap();
        let fake = Arc::new(Fake::new(vec![tool_turn(&[("t1", "bash", json!({"command": "echo \"var=$KUN_NATIVE_TEST_VAR run=$KUN_BUS_RUN\""}))], 10), text_turn("ok", 10)]));
        let mut j = job(dir.path(), "x");
        j.env = vec![("KUN_NATIVE_TEST_VAR".into(), "from-the-job".into()), ("KUN_BUS_RUN".into(), "token-1".into())];
        let (r, _) = go(&j, &fake, dir.path()).await;
        assert!(r.is_ok());
        assert!(results_seen(&fake)[0].0.contains("var=from-the-job run=token-1"), "{:?}", results_seen(&fake));
        assert!(std::env::var("KUN_NATIVE_TEST_VAR").is_err() && std::env::var("KUN_BUS_RUN").is_err());
        // Another job beside it does not see the first one's variables.
        let other = Arc::new(Fake::new(vec![tool_turn(&[("t1", "bash", json!({"command": "echo \"var=[$KUN_NATIVE_TEST_VAR]\""}))], 10), text_turn("ok", 10)]));
        go(&job(dir.path(), "x"), &other, dir.path()).await.0.unwrap();
        assert!(results_seen(&other)[0].0.contains("var=[]"));
    }

    #[tokio::test]
    async fn a_background_shell_gets_the_env_too() {
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("bg.txt");
        let line = format!("echo $KUN_NATIVE_TEST_VAR > {}", out.display());
        let fake = Arc::new(Fake::new(vec![tool_turn(&[("t1", "bash", json!({"command": line, "run_in_background": true}))], 10), tool_turn(&[("t2", "bash", json!({"command": "sleep 1"}))], 10), text_turn("ok", 10)]));
        let mut j = job(dir.path(), "x");
        j.env = vec![("KUN_NATIVE_TEST_VAR".into(), "bg-env".into())];
        go(&j, &fake, dir.path()).await.0.unwrap();
        assert_eq!(std::fs::read_to_string(out).unwrap().trim(), "bg-env");
    }

    /// `sleep 30 &` leaves a grandchild; its pid goes to a file so the test can look for it after the stop.
    fn grandchild(file: &Path) -> serde_json::Value {
        json!({"command": format!("sleep 30 & echo $! > {}; sleep 30", file.display())})
    }

    #[tokio::test]
    async fn dropping_the_run_kills_every_process_group_the_shell_started() {
        let dir = tempfile::tempdir().unwrap();
        let (fg, bg) = (dir.path().join("fg.pid"), dir.path().join("bg.pid"));
        let fake = Arc::new(Fake::new(vec![
            tool_turn(&[("t1", "bash", json!({"command": format!("sleep 30 & echo $! > {}; sleep 30", bg.display()), "run_in_background": true}))], 10),
            tool_turn(&[("t2", "bash", grandchild(&fg))], 10),
            text_turn("never", 10),
        ]));
        let j = job(dir.path(), "x");
        let (sessions, home) = (dir.path().join("sessions"), dir.path().join("home"));
        let model = Ok(model(&fake));
        let started = Instant::now();
        // What the chat's Stop does: the future is dropped (here, aborted) while the shell is still running.
        let run = tokio::spawn(async move { drive(&j, |_| {}, model, &sessions, Some(home)).await });
        let (fg_pid, bg_pid) = (pid_in(&fg).await, pid_in(&bg).await);
        assert!(alive(&fg_pid) && alive(&bg_pid));
        run.abort();
        assert!(run.await.unwrap_err().is_cancelled());
        assert!(gone(&fg_pid).await, "the foreground grandchild {fg_pid} survived the stop");
        assert!(gone(&bg_pid).await, "the background grandchild {bg_pid} survived the stop");
        assert!(started.elapsed() < Duration::from_secs(20));
    }

    #[tokio::test]
    async fn the_job_timeout_ends_the_run_and_kills_the_shell() {
        let dir = tempfile::tempdir().unwrap();
        let pidfile = dir.path().join("t.pid");
        let fake = Arc::new(Fake::new(vec![tool_turn(&[("t1", "bash", grandchild(&pidfile))], 10), text_turn("never", 10)]));
        let mut j = job(dir.path(), "x");
        j.timeout_secs = Some(3);
        let started = Instant::now();
        let (r, events) = go(&j, &fake, dir.path()).await;
        assert!(matches!(r, Err(DriverError::Timeout(3))), "{r:?}");
        assert!(started.elapsed() < Duration::from_secs(15), "{:?}", started.elapsed());
        assert!(!kinds(&events).contains(&"done"), "{events:?}");
        let pid = pid_in(&pidfile).await;
        assert!(gone(&pid).await, "the grandchild {pid} survived the timeout");
    }
}

/// A real run through the new path: `cargo test --locked smoke_omniroute -- --ignored --nocapture`.
#[tokio::test]
#[ignore = "needs OmniRoute on 127.0.0.1:20128 and its key (env or keychain)"]
async fn smoke_omniroute() {
    use super::route::{Route, resolve};
    let dir = tempfile::tempdir().unwrap();
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
    let mut j = job(root, "list the files in src/components/agent and count the .rs files");
    j.permission_mode = PermissionMode::ReadOnly;
    j.timeout_secs = Some(240);
    let r = drive(&j, |e| println!("{e:?}"), resolve(Route::OmniRoute, None), &dir.path().join("sessions"), Some(dir.path().join("home"))).await;
    println!("result: {r:?}");
    assert!(r.is_ok());
}
