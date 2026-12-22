//! The loop of a plan's run: which `plan next` is asked for when, with up to two steps side by side. kun decides whether a second
//! step may run beside the first (both only read, or they work in different repos); this only asks. Pure but for `next` and `tell`.

use std::{
    future::{Future, poll_fn},
    pin::Pin,
    task::Poll,
};

use tokio::sync::mpsc::{UnboundedSender, unbounded_channel};

use super::{
    config::{MAX_STEPS_RUN, SIDE_BY_SIDE},
    runner::Line,
    types::{GabrielError, PlanRun, RunState, RunStep},
};

/// How one `plan next` names the step it has claimed.
pub(super) type Said = UnboundedSender<(usize, RunStep)>;

/// How one `plan next` ended, as the plan stands after it. A step that ran and was accepted leaves the plan running, or waiting
/// for the next press when each step needs one. Pure.
pub(super) fn after(parent: &str, end: Line, once: bool) -> PlanRun {
    let state = match end.result.as_deref() {
        Some("ran") if once => RunState::Waiting,
        Some("ran") => RunState::Running,
        Some("done") => RunState::Done,
        Some("held") => RunState::Held,
        Some("needs-owner") => RunState::NeedsOwner,
        Some("busy") => RunState::Busy,
        Some("blocked") => RunState::Blocked,
        _ => RunState::Failed,
    };
    PlanRun { parent: parent.to_owned(), state, step: end.step, steps: Vec::new(), missing: end.missing, refs: end.refs, reason: end.reason }
}

/// The first of the picks to end, taken out of the list.
async fn first<F: Future>(picks: &mut Vec<Pin<Box<F>>>) -> F::Output {
    poll_fn(|cx| {
        for i in 0..picks.len() {
            if let Poll::Ready(end) = picks[i].as_mut().poll(cx) {
                drop(picks.swap_remove(i));
                return Poll::Ready(end);
            }
        }
        Poll::Pending
    })
    .await
}

/// Runs steps until the plan stops by itself. `next(n, said)` runs one `plan next` and names its step through `said`; `tell` hears every
/// state. A second one is asked for only once the first has its step, so two never look at the same list. A step that fails or is held
/// starts nothing new; the one beside it finishes, and then the run ends with the reason.
pub(super) async fn drive<F, Fut>(parent: &str, once: bool, next: F, tell: impl Fn(PlanRun))
where
    F: Fn(usize, Said) -> Fut,
    Fut: Future<Output = Result<Line, GabrielError>>,
{
    let (said, mut heard) = unbounded_channel::<(usize, RunStep)>();
    let mut asked = 0;
    let mut picks = Vec::new();
    let mut going: Vec<(usize, RunStep)> = Vec::new();
    let mut why: Option<PlanRun> = None;
    let steps = |going: &[(usize, RunStep)]| going.iter().map(|(_, s)| s.clone()).collect::<Vec<_>>();
    let mut ask = |picks: &mut Vec<_>| {
        let (n, run) = (asked, next(asked, said.clone()));
        asked += 1;
        picks.push(Box::pin(async move { (n, run.await) }));
        asked < MAX_STEPS_RUN
    };
    let mut more = ask(&mut picks);
    loop {
        tokio::select! {
            biased;
            Some((n, step)) = heard.recv() => {
                going.push((n, step.clone()));
                tell(PlanRun { step: Some(step), steps: steps(&going), ..PlanRun::of(parent, RunState::Running) });
                if more && !once && why.is_none() && going.len() == picks.len() && picks.len() < SIDE_BY_SIDE {
                    more = ask(&mut picks);
                }
            }
            (n, end) = first(&mut picks) => {
                going.retain(|(m, _)| *m != n);
                let now = match end {
                    Ok(end) => after(parent, end, once),
                    Err(e) => PlanRun { reason: Some(e.to_string()), ..PlanRun::of(parent, RunState::Failed) },
                };
                let beside = !picks.is_empty();
                match now.state {
                    RunState::Running if why.is_none() => {
                        if !more {
                            why = Some(PlanRun { reason: Some("the plan ran more steps than it has".into()), ..PlanRun::of(parent, RunState::Failed) });
                        } else if going.len() == picks.len() {
                            more = ask(&mut picks);
                        }
                        tell(PlanRun { steps: steps(&going), ..now });
                    }
                    RunState::Running => tell(PlanRun { steps: steps(&going), ..now }),
                    // Nothing may run beside the step that is going: its end asks again.
                    RunState::Busy | RunState::Blocked | RunState::NeedsOwner | RunState::Done if beside => {}
                    RunState::Held if beside && now.step.is_none() => {}
                    _ => why = why.or(Some(now)),
                }
                if picks.is_empty() {
                    if let Some(end) = why {
                        tell(end);
                    }
                    return;
                }
            }
        }
    }
}

#[cfg(test)]
#[path = "drive_test.rs"]
mod tests;
