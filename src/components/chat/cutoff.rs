//! A Claude run that hits its usage limit after the answer began: the same session goes on once on a free route, and
//! stays there until the limit resets. Never a loop, never private work, never when Fallback is not automatic, and a free
//! run never moves itself to Claude.

use tauri::ipc::Channel;
use tokio::sync::oneshot;

use crate::{
    driver::{DriverKind, Event, Job, Unavailable},
    model::{self, Brain, reset},
    pack::station::RunClock,
    settings::FallbackPolicy,
};

use super::notice::reason_text;
use super::run::{RunCtx, RunEnd, deliver_all, ready_routes, run_job};
use super::setup::{RunSetup, SetupInputs};
use super::types::ChatError;

/// What the run is told when it goes on: the session's history is the task.
const CONTINUE: &str = "Your previous turn stopped at the usage limit of the model it ran on. Continue the same task from where it stopped. Do not start over and do not repeat finished steps.";

/// Whether a cut-off run may go on elsewhere. Pure.
pub(super) fn may_continue(kind: DriverKind, configured: Brain, fallback: FallbackPolicy, private: bool, session: Option<&str>) -> bool {
    kind == DriverKind::Claude && !configured.is_free() && fallback == FallbackPolicy::Auto && !private && session.is_some()
}

/// The free route a session already moved to, while it holds and is still ready. Private work never rides one: it runs on
/// Claude or not at all; nor does a run whose Fallback is not automatic.
pub(super) async fn sticky_route(kind: DriverKind, configured: Brain, fallback: FallbackPolicy, private: bool, session: Option<&str>) -> Option<Brain> {
    if !may_continue(kind, configured, fallback, private, session) {
        return None;
    }
    let b = session.and_then(model::fallback_get)?;
    ready_routes().await.contains(&b).then_some(b)
}

/// The line in the turn where the run moves. Pure.
pub(super) fn cut_notice(why: &Unavailable, route: Brain, arabic: bool) -> String {
    let (reason, label) = (reason_text(why, arabic), route.label());
    if arabic {
        format!("ملاحظة: توقف Claude ({reason}). يكمل {label} المهمة مجانًا حتى يتجدد الحد، والمزوّد المجاني يستطيع قراءة ما يُرسل إليه.")
    } else {
        format!("Note: Claude stopped ({reason}). {label} carries on with the task, free, until the limit resets. A free provider can read what it sends.")
    }
}

/// Until when the session stays on the free route: the reset the CLI named, else one usage window.
pub(super) fn holds_until(why: &Unavailable, now: i64, local_minutes: i32) -> i64 {
    match why {
        Unavailable::UsageLimit { resets_at: Some(t) } => reset::reset_at(t, now, local_minutes),
        _ => None,
    }
    .unwrap_or(now + reset::WINDOW_SECS)
}

/// The minutes the machine's clock is ahead of UTC, from its own zone name (UTC when unknown).
fn local_minutes(now: i64) -> i32 {
    let name = std::env::var("TZ").ok().or_else(|| std::fs::read_link("/etc/localtime").ok().map(|p| p.display().to_string())).unwrap_or_default();
    let name = name.rsplit_once("zoneinfo/").map_or(name.as_str(), |(_, z)| z);
    mailcraft_time::Zone::named(name).map_or(0, |z| z.offset_at(now))
}

fn now_secs() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| i64::try_from(d.as_secs()).unwrap_or(i64::MAX))
}

/// Goes on after `why` cut the run off, or shows what was held when it may not.
#[allow(clippy::too_many_arguments)] // the pieces of one run
pub(super) async fn carry_on(
    inputs: &SetupInputs,
    make_job: &impl Fn(RunSetup) -> Result<Job, ChatError>,
    why: Unavailable,
    held: Vec<Event>,
    allowed: bool,
    arabic: bool,
    rx: &mut oneshot::Receiver<()>,
    ctx: &RunCtx,
    channel: &Channel<Event>,
    seen: &mut Option<String>,
    clock: &mut RunClock,
) -> RunEnd {
    let route = if allowed { ready_routes().await.into_iter().find(|b| b.is_free()) } else { None };
    let (Some(route), Some(session)) = (route, seen.clone()) else {
        deliver_all(held, DriverKind::Claude, ctx, seen, channel);
        return RunEnd::Finished(Ok(()));
    };
    let job = inputs.setup(route).await.and_then(make_job).map(|mut j| {
        j.session = Some(session.clone());
        CONTINUE.clone_into(&mut j.prompt);
        j
    });
    let Ok(job) = job else {
        deliver_all(held, DriverKind::Claude, ctx, seen, channel);
        return RunEnd::Finished(Ok(()));
    };
    let _ = channel.send(Event::Text { text: cut_notice(&why, route, arabic) });
    let _ = channel.send(Event::Fallback { from: "Claude".into(), to: route.label().into(), reason: reason_text(&why, false) });
    let now = now_secs();
    model::fallback_until(&session, route, holds_until(&why, now, local_minutes(now)));
    run_job(&job, rx, false, ctx, channel, seen, clock).await
}

#[cfg(test)]
#[path = "cutoff_test.rs"]
mod tests;
