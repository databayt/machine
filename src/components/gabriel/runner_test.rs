use std::cell::RefCell;

use super::*;

fn line(raw: &str) -> Line {
    serde_json::from_str(raw).unwrap()
}

/// Runs the loop over scripted answers; the states it told, in order.
async fn told(once: bool, answers: &[&str]) -> Vec<RunState> {
    let left = RefCell::new(answers.iter().map(|a| line(a)).collect::<std::collections::VecDeque<_>>());
    let seen = RefCell::new(Vec::new());
    drive(
        "kun#9",
        once,
        || {
            let next = left.borrow_mut().pop_front().ok_or_else(|| GabrielError::Failed("asked once too often".into()));
            async move { next }
        },
        |r| seen.borrow_mut().push(r.state),
    )
    .await;
    assert!(left.borrow().is_empty(), "every answer was asked for");
    seen.into_inner()
}

const RAN: &str = r#"{"ok":true,"parent":"kun#9","result":"ran","step":{"ref":"kun#1","title":"one","n":1,"lane":"build"}}"#;

#[tokio::test]
async fn one_accept_runs_every_step_until_the_plan_is_done() {
    use RunState::{Done, Running};
    assert_eq!(told(false, &[RAN, RAN, r#"{"result":"done"}"#]).await, [Running, Running, Done]);
}

#[tokio::test]
async fn a_mode_that_asks_waits_for_a_press_after_each_step() {
    assert_eq!(told(true, &[RAN]).await, [RunState::Waiting]);
}

#[tokio::test]
async fn a_step_that_fails_is_held_or_needs_the_owner_ends_the_run() {
    use RunState::{Blocked, Busy, Failed, Held, NeedsOwner, Running};
    for (word, state) in [("failed", Failed), ("held", Held), ("needs-owner", NeedsOwner), ("busy", Busy), ("blocked", Blocked), ("something new", Failed)] {
        let end = format!(r#"{{"result":"{word}"}}"#);
        assert_eq!(told(false, &[RAN, &end]).await, [Running, state], "{word}");
    }
}

#[tokio::test]
async fn a_script_that_dies_ends_the_run_with_its_reason() {
    let seen = RefCell::new(Vec::new());
    drive("kun#9", false, || async { Err(GabrielError::NoNode) }, |r| seen.borrow_mut().push(r)).await;
    let seen = seen.into_inner();
    assert_eq!(seen.len(), 1);
    assert_eq!((seen[0].state, seen[0].reason.as_deref()), (RunState::Failed, Some("node is not installed")));
}

#[test]
fn a_held_step_says_what_is_missing() {
    let run = after("kun#9", line(r#"{"result":"held","step":{"ref":"kun#1","title":"one","n":1,"lane":"build"},"missing":["acceptance checklist 0/1 done"]}"#), false);
    assert_eq!(run.state, RunState::Held);
    assert_eq!(run.missing, ["acceptance checklist 0/1 done"]);
    assert_eq!(run.step.unwrap().reference, "kun#1");
}

#[test]
fn a_plan_nobody_ran_has_no_state() {
    assert_eq!(state_of("kun#404"), None);
}

const REAL_READY: &str = r#"{"ok":true,"parent":"kun#9","step":{"ref":"kun#11","title":"step 1","n":1,"lane":"build"},"missing":[],"reason":null,"result":"ready"}"#;
const REAL_OWNER: &str = r#"{"ok":true,"parent":"kun#9","step":null,"missing":[],"reason":"nothing ready; kun#12 wait for the owner's yes","result":"needs-owner","refs":["kun#12"]}"#;
const REAL_DONE: &str = r#"{"ok":true,"parent":"kun#9","step":null,"missing":[],"reason":"every step is closed","result":"done","refs":[]}"#;

/// Lines kun's gabriel.mjs printed in its fixture mode (`GABRIEL_FIXTURE=… plan next --json -- kun#9`).
#[test]
fn kuns_own_lines_are_read() {
    let ready = line(REAL_READY);
    assert_eq!(ready.step.unwrap().reference, "kun#11");
    let owner = after("kun#9", line(REAL_OWNER), false);
    assert_eq!((owner.state, owner.refs), (RunState::NeedsOwner, vec!["kun#12".to_owned()]));
    assert_eq!(after("kun#9", line(REAL_DONE), false).state, RunState::Done);
}

#[cfg(unix)]
mod process {
    use super::*;

    fn sh(script: &str) -> Command {
        let mut cmd = Command::new("sh");
        cmd.args(["-c", script]);
        cmd
    }

    fn alive(pid: &str) -> bool {
        std::process::Command::new("kill").args(["-0", pid]).stderr(Stdio::null()).status().unwrap().success()
    }

    /// Asks until it holds, for ten seconds at most.
    async fn until(what: &str, mut holds: impl FnMut() -> bool) {
        for _ in 0..200 {
            if holds() {
                return;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        panic!("never: {what}");
    }

    #[tokio::test]
    async fn stop_ends_the_script_and_what_it_started_and_a_late_word_changes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let pids = dir.path().join("pids");
        let script = format!(
            r#"echo '{{"event":"step","step":{{"ref":"kun#1","title":"one","n":1,"lane":"build"}}}}'; sleep 60 & echo "$$ $!" > '{}'; wait"#,
            pids.display()
        );
        let parent = "kun#90001";
        assert_eq!(start_with(parent, false, move || Ok(sh(&script))).state, RunState::Running);
        until("the step is told while it runs", || state_of(parent).unwrap().step.is_some()).await;
        until("the pids are written", || std::fs::read_to_string(&pids).is_ok_and(|t| t.ends_with('\n'))).await;
        let text = std::fs::read_to_string(&pids).unwrap();
        assert!(text.split_whitespace().all(alive));
        let (run, freed) = end(parent).unwrap();
        assert_eq!((run.state, freed), (RunState::Stopped, vec!["kun#1".to_owned()]));
        until("both processes are gone", || !text.split_whitespace().any(alive)).await;
        tell(PlanRun::of(parent, RunState::Done));
        assert_eq!(state_of(parent).unwrap().state, RunState::Stopped);
    }

    #[tokio::test]
    async fn a_step_that_talks_a_lot_on_stderr_still_ends_well() {
        let script = r#"head -c 300000 /dev/zero | tr '\0' 'x' >&2 && echo '{"result":"done"}'"#;
        let mut started = None;
        assert_eq!(run_step("kun#90002", sh(script), &mut started).await.unwrap().result.as_deref(), Some("done"));
    }

    #[tokio::test]
    async fn a_script_with_no_last_word_fails_with_what_it_said_and_names_its_step() {
        let script = r#"echo '{"event":"step","step":{"ref":"kun#1","title":"one","n":1,"lane":"build"}}'; echo 'gh is not signed in' >&2; exit 1"#;
        let mut started = None;
        let said = run_step("kun#90003", sh(script), &mut started).await.unwrap_err().to_string();
        assert!(said.contains("gh is not signed in"), "{said}");
        assert_eq!(started.unwrap().reference, "kun#1");
    }

    #[tokio::test]
    async fn a_busy_plan_can_be_freed() {
        let parent = "kun#90004";
        start_with(parent, false, || Ok(sh(r#"echo '{"result":"busy","refs":["kun#7"]}'"#)));
        until("it is busy", || state_of(parent).unwrap().state == RunState::Busy).await;
        let (run, freed) = end(parent).unwrap();
        assert_eq!((run.state, freed), (RunState::Stopped, vec!["kun#7".to_owned()]));
    }
}
