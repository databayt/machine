use std::{collections::VecDeque, fs, future::Future, sync::Mutex};

use super::*;
use crate::server::{Call, RunOut, Runner};
use super::{config::LOG_BYTES, queries::tail_text};

const FIXTURE: &str = include_str!("fixtures/list.json");

/// Records every call and answers from a queue (an empty queue answers "exit 0, nothing printed").
struct Fake {
    calls: Mutex<Vec<Call>>,
    replies: Mutex<VecDeque<Result<RunOut, String>>>,
}

impl Fake {
    fn with(replies: Vec<Result<RunOut, String>>) -> Self {
        Self {
            calls: Mutex::new(Vec::new()),
            replies: Mutex::new(replies.into()),
        }
    }
    fn argvs(&self) -> Vec<Vec<String>> {
        self.calls
            .lock()
            .unwrap()
            .iter()
            .map(|c| c.args.clone())
            .collect()
    }
}

impl Runner for Fake {
    fn run(&self, call: &Call) -> impl Future<Output = Result<RunOut, String>> + Send {
        self.calls.lock().unwrap().push(call.clone());
        let reply = self.replies.lock().unwrap().pop_front().unwrap_or_else(|| {
            Ok(RunOut {
                code: Some(0),
                ..RunOut::default()
            })
        });
        async move { reply }
    }
}

#[allow(clippy::unnecessary_wraps)]
fn ok(stdout: &str) -> Result<RunOut, String> {
    Ok(RunOut {
        code: Some(0),
        stdout: stdout.to_owned(),
        stderr: String::new(),
    })
}

#[allow(clippy::unnecessary_wraps)]
fn failed(stdout: &str, stderr: &str) -> Result<RunOut, String> {
    Ok(RunOut {
        code: Some(1),
        stdout: stdout.to_owned(),
        stderr: stderr.to_owned(),
    })
}

fn kun_with(source: Option<&str>) -> tempfile::TempDir {
    let kun = tempfile::tempdir().unwrap();
    if let Some(text) = source {
        let path = kun.path().join(SCRIPT);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }
    kun
}

const NEW_SOURCE: &str = "#!/usr/bin/env node\n// jobs.mjs contract v1\n";

fn block_on<F: Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(f)
}

#[test]
fn the_fixture_reads_every_platform_and_state() {
    let jobs = parse_list(FIXTURE).unwrap();
    assert_eq!(jobs.len(), 7);
    let platforms: Vec<&str> = jobs.iter().map(|j| j.platform.as_str()).collect();
    for p in ["launchd", "hermes", "gh", "cf"] {
        assert!(platforms.contains(&p), "{p}");
    }
    let domains = jobs.iter().find(|j| j.key == "domains").unwrap();
    assert_eq!(domains.state, "red");
    assert!(domains.needs_human);
    assert_eq!(
        domains.issue.as_deref(),
        Some("https://github.com/databayt/kun/issues/200")
    );
    assert_eq!(domains.actions, ["run", "pause", "log"]);
    assert!(
        jobs.iter()
            .any(|j| j.state == "paused" && j.paused && j.actions == ["run", "resume", "log"])
    );
    assert!(jobs.iter().any(|j| j.state == "unknown"));
    assert!(jobs.iter().any(|j| j.state == "ok"));
    let cf = jobs.iter().find(|j| j.platform == "cf").unwrap();
    assert_eq!(cf.actions.len(), 0);
    assert!(cf.logs.is_none() && cf.label.is_none());
}

#[test]
fn a_list_tolerates_extras_nulls_and_junk_rows() {
    let out = r#"noise
[{"key":"a","state":"weird","actions":["run","fly"],"future":1,"next":null,"issue":"http://evil.example/x"},{"nokey":1},{"key":"-x"},3]"#;
    let jobs = parse_list(out).unwrap();
    assert_eq!(jobs.len(), 1);
    assert_eq!(jobs[0].state, "unknown");
    assert_eq!(jobs[0].actions, ["run"]);
    assert_eq!(jobs[0].issue, None);
    assert!(parse_list("not json").is_none());
    assert!(parse_list("{\"a\":1}").is_none());
}

#[test]
fn keys_are_checked_strictly() {
    for good in [
        "domains",
        "hermes:databayt-4h-heartbeat",
        "gh:databayt/kun/domains.yml",
        "cf:kun/api/social/cron",
        "a b",
        "x[*]",
    ] {
        assert!(valid_key(good), "{good}");
    }
    for bad in [
        "",
        "-x",
        " x",
        "a;b",
        "a$b",
        "a\nb",
        "a`b",
        "a\"b",
        "../x\\y",
        &"a".repeat(161),
    ] {
        assert!(!valid_key(bad), "{bad:?}");
    }
    assert!(valid_key(&"a".repeat(160)));
}

#[test]
fn log_lines_are_clamped() {
    assert_eq!(log_lines(None), 80);
    assert_eq!(log_lines(Some(0)), 1);
    assert_eq!(log_lines(Some(20)), 20);
    assert_eq!(log_lines(Some(99_999)), 500);
}

#[test]
fn an_action_must_be_offered_by_the_row() {
    let jobs = parse_list(FIXTURE).unwrap();
    assert!(check_action(&jobs, "domains", "run").is_ok());
    assert!(matches!(
        check_action(&jobs, "domains", "resume"),
        Err(JobsError::NotAllowed)
    ));
    assert!(matches!(
        check_action(&jobs, "domains", "delete"),
        Err(JobsError::NotAllowed)
    ));
    assert!(matches!(
        check_action(&jobs, "cf:kun/api/social/cron", "run"),
        Err(JobsError::NotAllowed)
    ));
    assert!(matches!(
        check_action(&jobs, "nope", "run"),
        Err(JobsError::NotFound)
    ));
    assert!(matches!(
        check_action(&jobs, "-rf", "run"),
        Err(JobsError::BadKey)
    ));
    let paused = jobs.iter().find(|j| j.paused).unwrap();
    assert!(check_action(&jobs, &paused.key, "resume").is_ok());
    assert!(matches!(
        check_action(&jobs, &paused.key, "pause"),
        Err(JobsError::NotAllowed)
    ));
}

#[test]
fn no_script_or_no_marker_is_a_typed_error_and_nothing_runs() {
    let fake = Fake::with(vec![]);
    let none = kun_with(None);
    let l = block_on(list_with(&fake, none.path()));
    assert!(!l.available);
    assert_eq!(l.error.as_deref(), Some("kun engine not on this Mac"));
    let old = kun_with(Some("// old script\n"));
    assert!(!block_on(list_with(&fake, old.path())).available);
    assert!(matches!(
        block_on(act_with(&fake, old.path(), "run", "domains")),
        Err(JobsError::Run(_))
    ));
    assert_eq!(fake.argvs().len(), 0);
}

#[test]
fn list_runs_the_script_with_argv_only() {
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![ok(FIXTURE)]);
    let l = block_on(list_with(&fake, kun.path()));
    assert!(l.available);
    assert_eq!(l.jobs.len(), 7);
    let argv = &fake.argvs()[0];
    assert!(argv[0].ends_with("jobs.mjs"));
    assert_eq!(&argv[1..], ["list", "--json"]);
}

#[test]
fn an_action_lists_first_then_runs_one_argv_element_per_word() {
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![ok(FIXTURE), ok("{\"ok\":true}")]);
    block_on(act_with(&fake, kun.path(), "pause", "domains")).unwrap();
    let argvs = fake.argvs();
    assert_eq!(argvs.len(), 2);
    assert_eq!(&argvs[1][1..], ["pause", "domains", "--json"]);
}

#[test]
fn a_time_is_hh_mm_and_only_a_launchd_job_is_moved() {
    for ok_time in ["00:00", "08:00", "23:59"] {
        assert!(valid_time(ok_time), "{ok_time}");
    }
    for bad in ["", "8:00", "24:00", "12:60", "12-30", "12:3a", "08:00 ", "08:000"] {
        assert!(!valid_time(bad), "{bad:?}");
    }
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![ok(FIXTURE), ok("{\"ok\":true}"), ok(FIXTURE)]);
    block_on(reschedule_with(&fake, kun.path(), "domains", "08:30")).unwrap();
    assert_eq!(&fake.argvs()[1][1..], ["reschedule", "domains", "08:30", "--apply"]);
    // A bad time stops before the list; a hermes job is refused after it.
    assert!(matches!(block_on(reschedule_with(&fake, kun.path(), "domains", "8:30")), Err(JobsError::BadTime)));
    assert!(matches!(block_on(reschedule_with(&fake, kun.path(), "hermes:databayt-4h-heartbeat", "08:30")), Err(JobsError::NotAllowed)));
    assert_eq!(fake.argvs().len(), 3);
}

#[test]
fn a_mode_is_checked_before_anything_runs() {
    assert_eq!(mode_words("auto", None).unwrap(), ["auto"]);
    assert_eq!(mode_words("time", Some("08:30")).unwrap(), ["time", "08:30"]);
    assert_eq!(mode_words("interval", Some("4")).unwrap(), ["every", "4"]);
    assert!(matches!(mode_words("time", Some("8:30")), Err(JobsError::BadTime)));
    for (m, v) in [("cron", None), ("auto", Some("1")), ("time", None), ("interval", None), ("interval", Some("0")), ("interval", Some("25")), ("interval", Some("-1")), ("interval", Some("+4")), ("interval", Some("1.5"))] {
        assert!(matches!(mode_words(m, v), Err(JobsError::BadMode | JobsError::BadTime)), "{m} {v:?}");
    }
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![ok(FIXTURE), ok("{\"ok\":true}"), ok(FIXTURE)]);
    block_on(set_mode_with(&fake, kun.path(), "domains", "interval", Some("6"))).unwrap();
    assert_eq!(&fake.argvs()[1][1..], ["mode", "domains", "every", "6", "--apply"]);
    assert!(matches!(block_on(set_mode_with(&fake, kun.path(), "domains", "interval", Some("99"))), Err(JobsError::BadMode)));
    assert!(matches!(block_on(set_mode_with(&fake, kun.path(), "hermes:databayt-4h-heartbeat", "auto", None)), Err(JobsError::NotAllowed)));
    assert_eq!(fake.argvs().len(), 3);
}

#[test]
fn an_unlisted_key_or_a_disallowed_verb_never_reaches_the_script() {
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![ok(FIXTURE), ok(FIXTURE), ok(FIXTURE)]);
    assert!(matches!(
        block_on(act_with(&fake, kun.path(), "run", "ghost")),
        Err(JobsError::NotFound)
    ));
    assert!(matches!(
        block_on(act_with(&fake, kun.path(), "resume", "domains")),
        Err(JobsError::NotAllowed)
    ));
    assert!(matches!(
        block_on(act_with(&fake, kun.path(), "run", "a;rm -rf /")),
        Err(JobsError::BadKey)
    ));
    // The bad key is refused before even a list; the other two listed once each and ran nothing more.
    assert_eq!(fake.argvs().len(), 2);
}

#[test]
fn a_failed_action_reports_the_scripts_own_error() {
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![
        ok(FIXTURE),
        failed(
            "{\"ok\":false,\"error\":\"launchctl refused\"}\n",
            "jobs: launchctl refused\n",
        ),
    ]);
    let e = block_on(act_with(&fake, kun.path(), "run", "domains")).unwrap_err();
    assert_eq!(e.to_string(), "launchctl refused");
}

#[test]
fn the_log_asks_for_a_clamped_tail_and_cuts_a_huge_one() {
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![ok(FIXTURE), ok("line one\nline two\n")]);
    let text = block_on(log_with(&fake, kun.path(), "domains", Some(9_000))).unwrap();
    assert_eq!(text, "line one\nline two\n");
    assert_eq!(&fake.argvs()[1][1..], ["log", "domains", "--lines", "500"]);
    let big = "é".repeat(LOG_BYTES);
    assert!(tail_text(&big).len() <= LOG_BYTES);
    // cf rows offer no log.
    let fake = Fake::with(vec![ok(FIXTURE)]);
    assert!(matches!(
        block_on(log_with(&fake, kun.path(), "cf:kun/api/social/cron", None)),
        Err(JobsError::NotAllowed)
    ));
}
