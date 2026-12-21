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
