//! `bash`, `bash_output`, `kill_shell`. Unix shells only: the sandbox of a Windows runner has no `sh` syntax to test with.
#![cfg(unix)]

use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tokio::sync::watch;

use super::{
    args::text_of,
    bash::Bash,
    proc::{Capture, OUT_CAP},
    shell::{BashOutput, KillShell},
};
use crate::agent::tool::{Tool, ToolCtx};

fn ctx(dir: &std::path::Path) -> ToolCtx {
    ToolCtx::new(dir.to_path_buf(), watch::channel(false).1)
}

async fn run(t: &dyn Tool, c: &ToolCtx, input: Value) -> (String, bool) {
    let o = t.run(c, input).await;
    (text_of(&o), o.is_error)
}

fn alive(pid: &str) -> bool {
    std::process::Command::new("kill").args(["-0", pid]).stderr(std::process::Stdio::null()).status().is_ok_and(|s| s.success())
}

async fn gone(pid: &str) -> bool {
    for _ in 0..60 {
        if !alive(pid) {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    false
}

#[tokio::test]
async fn runs_in_the_working_folder_with_both_streams_and_the_exit_code() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    let (ok, err) = run(&Bash, &c, json!({"command": "pwd; echo out; echo oops >&2", "description": "show"})).await;
    assert!(!err);
    let real = std::fs::canonicalize(dir.path()).unwrap();
    assert!(ok.contains(real.to_str().unwrap()) && ok.contains("out") && ok.contains("oops") && ok.ends_with("[exit code: 0]"), "{ok}");
    let (bad, err) = run(&Bash, &c, json!({"command": "echo hi; exit 3"})).await;
    assert!(err && bad.contains("hi") && bad.ends_with("[exit code: 3]"), "{bad}");
    let (quiet, _) = run(&Bash, &c, json!({"command": "true"})).await;
    assert_eq!(quiet, "(no output)\n[exit code: 0]");
    assert!(run(&Bash, &c, json!({"command": "  "})).await.1);
    assert!(run(&Bash, &c, json!({})).await.1);
    assert!(!Bash.read_only() && BashOutput.read_only() && !KillShell.read_only());
}

#[tokio::test]
async fn a_timeout_kills_the_whole_process_group() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    // A grandchild that would outlive the shell: it prints its pid, then both sleep.
    let started = Instant::now();
    let (out, err) = run(&Bash, &c, json!({"command": "sleep 30 & echo $!; sleep 30", "timeout_ms": 3000})).await;
    // 3 s, not less: a busy CI runner can take most of a second to start a login shell.
    assert!(err && out.contains("timed out after 3000 ms"), "{out}");
    assert!(started.elapsed() < Duration::from_secs(10));
    let pid = out.lines().next().unwrap().trim().to_owned();
    assert!(pid.chars().all(|ch| ch.is_ascii_digit()), "{out}");
    assert!(gone(&pid).await, "the grandchild {pid} survived the timeout");
}

#[tokio::test]
async fn cancelling_kills_the_command() {
    let dir = tempfile::tempdir().unwrap();
    let (tx, rx) = watch::channel(false);
    let c = ToolCtx::new(dir.path().to_path_buf(), rx);
    let started = Instant::now();
    let h = tokio::spawn(async move { run(&Bash, &c, json!({"command": "sleep 30"})).await });
    tokio::time::sleep(Duration::from_millis(300)).await;
    tx.send(true).unwrap();
    let (out, err) = h.await.unwrap();
    assert!(err && out.contains("interrupted"), "{out}");
    assert!(started.elapsed() < Duration::from_secs(10));
}

#[tokio::test]
async fn long_output_keeps_its_start_and_end() {
    let dir = tempfile::tempdir().unwrap();
    let (out, _) = run(&Bash, &ctx(dir.path()), json!({"command": "echo START; head -c 100000 /dev/zero | tr '\\0' x; echo; echo END"})).await;
    assert!(out.starts_with("START") && out.contains("END") && out.contains("bytes of output left out"), "{}", &out[..60]);
    assert!(out.len() < OUT_CAP + 200, "{}", out.len());
}

#[test]
fn capture_squeezes_and_reads_from_a_cursor() {
    let mut cap = Capture::default();
    cap.push(b"one\n");
    let (a, end) = cap.since(0);
    assert_eq!((a.as_str(), end), ("one\n", 4));
    cap.push(b"two\n");
    assert_eq!(cap.since(end).0, "two\n");
    assert_eq!(cap.since(cap.end()).0, "");
    let mut big = Capture::default();
    for _ in 0..(5 * 1024 * 1024 / 1000) {
        big.push(&[b'a'; 1000]);
    }
    let shown = big.render();
    assert!(shown.len() < OUT_CAP + 100 && shown.contains("left out"));
    assert!(big.since(0).0.starts_with('['), "dropped bytes are announced");
}

#[tokio::test]
async fn a_background_command_has_a_handle_new_output_and_can_be_killed() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    let (msg, err) = run(&Bash, &c, json!({"command": "echo first; sleep 1; echo second; sleep 30", "run_in_background": true})).await;
    assert!(!err && msg.contains("shell_1"), "{msg}");
    let mut seen = String::new();
    for _ in 0..60 {
        tokio::time::sleep(Duration::from_millis(100)).await;
        seen.push_str(&run(&BashOutput, &c, json!({"id": "shell_1"})).await.0);
        if seen.contains("second") {
            break;
        }
    }
    assert!(seen.contains("first") && seen.contains("second") && seen.contains("still running"), "{seen}");
    let (again, _) = run(&BashOutput, &c, json!({"id": "shell_1"})).await;
    assert!(again.starts_with("(no new output)"), "output is handed out once: {again}");
    let (k, err) = run(&KillShell, &c, json!({"id": "shell_1"})).await;
    assert!(!err && k.contains("killed"), "{k}");
    assert!(run(&BashOutput, &c, json!({"id": "shell_1"})).await.0.contains("killed"));
    assert!(run(&KillShell, &c, json!({"id": "shell_1"})).await.0.contains("already ended"));
    let (unknown, err) = run(&BashOutput, &c, json!({"id": "shell_9"})).await;
    assert!(err && unknown.contains("shell_1"), "{unknown}");
}

#[tokio::test]
async fn a_finished_background_command_reports_its_exit_code() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    run(&Bash, &c, json!({"command": "echo done; exit 4", "run_in_background": true})).await;
    // Polled, not one fixed sleep: shell start-up time varies a lot on a busy CI runner.
    let mut out = String::new();
    for _ in 0..100 {
        tokio::time::sleep(Duration::from_millis(100)).await;
        out.push_str(&run(&BashOutput, &c, json!({"id": "shell_1"})).await.0);
        if out.contains("exit code") {
            break;
        }
    }
    assert!(out.contains("done") && out.contains("exit code 4"), "{out}");
}

#[tokio::test]
async fn dropping_the_session_kills_background_commands() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    run(&Bash, &c, json!({"command": "echo $$ > pid.txt; exec sleep 30", "run_in_background": true})).await;
    tokio::time::sleep(Duration::from_millis(600)).await;
    let pid = std::fs::read_to_string(dir.path().join("pid.txt")).unwrap().trim().to_owned();
    assert!(alive(&pid));
    drop(c);
    assert!(gone(&pid).await, "the background command {pid} outlived its session");
}
