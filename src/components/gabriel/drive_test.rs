use std::{cell::RefCell, collections::VecDeque, time::Duration};

use super::*;

fn line(raw: &str) -> Line {
    serde_json::from_str(raw).unwrap()
}

fn step(n: u32) -> RunStep {
    RunStep { reference: format!("kun#{n}"), title: format!("step {n}"), n, lane: "build".into() }
}

/// One scripted `plan next`: the step it claims, how long it works, and its last word.
type Pick = (Option<u32>, u64, &'static str);

/// Runs the loop over scripted picks. What was told: the state and the steps running then.
async fn told(once: bool, picks: &[Pick]) -> Vec<(RunState, Vec<u32>)> {
    let left = RefCell::new(picks.iter().copied().collect::<VecDeque<_>>());
    let seen = RefCell::new(Vec::new());
    drive(
        "kun#9",
        once,
        |id, said| {
            let next = left.borrow_mut().pop_front();
            async move {
                let (claims, works, word) = next.ok_or_else(|| GabrielError::Failed("asked once too often".into()))?;
                if let Some(n) = claims {
                    said.send((id, step(n))).unwrap();
                }
                tokio::time::sleep(Duration::from_secs(works)).await;
                Ok(Line { step: claims.map(step), ..line(&format!(r#"{{"result":"{word}"}}"#)) })
            }
        },
        |r| seen.borrow_mut().push((r.state, r.steps.iter().map(|s| s.n).collect())),
    )
    .await;
    assert!(left.borrow().is_empty(), "every pick was asked for");
    seen.into_inner()
}

#[tokio::test(start_paused = true)]
async fn one_accept_runs_every_step_until_the_plan_is_done() {
    use RunState::{Done, Running};
    // Nothing may run beside a step here: the second pick says busy each time.
    let picks = [(Some(1), 9, "ran"), (None, 1, "busy"), (Some(2), 9, "ran"), (None, 1, "blocked"), (None, 1, "done")];
    assert_eq!(told(false, &picks).await, [(Running, vec![1]), (Running, vec![]), (Running, vec![2]), (Running, vec![]), (Done, vec![])]);
}

#[tokio::test(start_paused = true)]
async fn two_steps_run_side_by_side_and_never_three() {
    use RunState::{Done, Running};
    // 1 is slow; 2 and then 3 run beside it.
    let picks = [(Some(1), 50, "ran"), (Some(2), 10, "ran"), (Some(3), 10, "ran"), (None, 1, "busy"), (None, 1, "done")];
    let seen = told(false, &picks).await;
    assert_eq!(
        seen,
        [
            (Running, vec![1]),
            (Running, vec![1, 2]),
            (Running, vec![1]),
            (Running, vec![1, 3]),
            (Running, vec![1]),
            (Running, vec![]),
            (Done, vec![]),
        ]
    );
}

#[tokio::test(start_paused = true)]
async fn a_failed_step_starts_nothing_new_and_the_one_beside_it_finishes() {
    use RunState::{Failed, Running};
    let picks = [(Some(1), 50, "ran"), (Some(2), 10, "failed")];
    assert_eq!(told(false, &picks).await, [(Running, vec![1]), (Running, vec![1, 2]), (Running, vec![]), (Failed, vec![])]);
}

#[tokio::test(start_paused = true)]
async fn a_mode_that_asks_runs_one_step_for_each_press() {
    use RunState::{Running, Waiting};
    assert_eq!(told(true, &[(Some(1), 5, "ran")]).await, [(Running, vec![1]), (Waiting, vec![])]);
}

#[tokio::test(start_paused = true)]
async fn what_stops_a_plan_with_nothing_running_is_its_end() {
    use RunState::{Blocked, Busy, Failed, Held, NeedsOwner};
    for (word, state) in [("failed", Failed), ("held", Held), ("needs-owner", NeedsOwner), ("busy", Busy), ("blocked", Blocked), ("something new", Failed)] {
        assert_eq!(told(false, &[(None, 1, word)]).await, [(state, vec![])], "{word}");
    }
}

#[tokio::test(start_paused = true)]
async fn a_plan_that_goes_round_is_ended() {
    let seen = told(false, &[(Some(1), 1, "ran"); MAX_STEPS_RUN]).await;
    assert_eq!(seen.last().unwrap().0, RunState::Failed);
}

#[tokio::test]
async fn a_script_that_dies_ends_the_run_with_its_reason() {
    let seen = RefCell::new(Vec::new());
    drive("kun#9", false, |_, _| async { Err(GabrielError::NoNode) }, |r| seen.borrow_mut().push(r)).await;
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
