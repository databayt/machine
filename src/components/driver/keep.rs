//! The last chat's Claude, kept open for its next message: that one is answered in a second or two, where a new process
//! starts its hooks and servers again.
//!
//! One process at a time, for five minutes: an open Claude with its servers holds 200 to 300 MB. It is used again only for
//! the same chat with the same folder, flags, mode and environment; anything else starts a new one, which reads the chat
//! from its transcript as before. A run that failed, was stopped or left work in the background is never kept.

use std::{
    path::PathBuf,
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

use tokio::{
    io::{BufReader, Lines},
    process::{Child, ChildStdout},
};

use super::{DriverKind, Job, config::PROSE_FLAG, pipe::{Pipe, PIPE, PROMPT_FLAG}};
use crate::door::bus::BUS_ENV;

/// How long an idle Claude stays open.
const IDLE: Duration = Duration::from_mins(5);
/// Claude still writes the end of a turn to the transcript for a moment after its result.
const SETTLE: Duration = Duration::from_secs(3);

pub(super) struct Kept {
    pub(super) child: Child,
    pub(super) lines: Lines<BufReader<ChildStdout>>,
    pub(super) pipe: Pipe,
    session: String,
    key: String,
    since: Instant,
    /// The transcript and its length once settled: another program that continued the chat has made it longer.
    transcript: Option<(PathBuf, u64)>,
}

static KEPT: Mutex<Option<Kept>> = Mutex::new(None);

fn slot() -> MutexGuard<'static, Option<Kept>> {
    KEPT.lock().unwrap_or_else(PoisonError::into_inner)
}

/// What must be the same for a process to take the next message: everything it was started with but the run's token and the
/// text around the prompt. Pure.
fn key(job: &Job) -> String {
    let args: Vec<_> = job.extra_args.as_chunks::<2>().0.iter().filter(|p| p[0] != PROSE_FLAG).collect();
    let env: Vec<_> = job.env.iter().filter(|(k, _)| k != BUS_ENV).collect();
    format!("{:?}", (&job.cwd, job.permission_mode, args, env))
}

/// The person's own Claude, asked over its pipe and with no time limit: a chat's run. A free route's proxy ends with its run. Pure.
fn may_keep(job: &Job) -> bool {
    job.driver == DriverKind::Claude
        && job.timeout_secs.is_none()
        && job.extra_args.as_chunks::<2>().0.iter().any(|p| p[0] == PROMPT_FLAG && p[1] == PIPE)
        && !job.env.iter().any(|(k, _)| k == "ANTHROPIC_BASE_URL")
}

fn length(path: &PathBuf) -> Option<u64> {
    std::fs::metadata(path).ok().map(|m| m.len())
}

fn fits(k: &Kept, job: &Job) -> bool {
    may_keep(job) && job.session.as_deref() == Some(k.session.as_str()) && k.key == key(job) && k.since.elapsed() < IDLE && k.transcript.as_ref().is_none_or(|(path, len)| length(path) == Some(*len))
}

/// The token of the process that will take this job, which its servers and tools already hold.
pub(crate) fn token(job: &Job) -> Option<String> {
    slot().as_ref().filter(|k| fits(k, job)).map(|k| k.pipe.token().to_owned())
}

/// The open Claude of this chat, if it can take the job. One that cannot is closed when it is this chat's.
pub(super) async fn take(job: &Job) -> Option<Kept> {
    let mut kept = {
        let mut slot = slot();
        if slot.as_ref().is_none_or(|k| job.session.as_deref() != Some(k.session.as_str())) {
            return None;
        }
        slot.take().filter(|k| fits(k, job) && job.env.iter().any(|(n, v)| n == BUS_ENV && v == k.pipe.token()))?
    };
    // It spoke while nobody listened (another session wrote to it): its next lines would not be this answer.
    let quiet = tokio::time::timeout(Duration::from_millis(5), async {
        while let Ok(Some(line)) = kept.lines.next_line().await {
            if ["\"result\"", "\"assistant\"", "\"control_request\""].iter().any(|t| line.contains(&format!("\"type\":{t}"))) {
                return;
            }
        }
    })
    .await
    .is_err();
    (quiet && matches!(kept.child.try_wait(), Ok(None))).then_some(kept)
}

/// Keeps a run's Claude after its answer, in place of the one kept before.
pub(super) fn park(child: Child, lines: Lines<BufReader<ChildStdout>>, pipe: Pipe, session: String, job: &Job) {
    if !may_keep(job) || pipe.token().is_empty() {
        return;
    }
    let since = Instant::now();
    let id = session.clone();
    *slot() = Some(Kept { child, lines, pipe, session, key: key(job), since, transcript: None });
    tokio::spawn(async move {
        tokio::time::sleep(SETTLE).await;
        let read = tokio::task::spawn_blocking(move || crate::chat::carry::transcript_of(&id).and_then(|p| length(&p).map(|n| (p, n)))).await.ok().flatten();
        if let Some(k) = slot().as_mut().filter(|k| k.since == since) {
            k.transcript = read;
        }
        tokio::time::sleep(IDLE.saturating_sub(SETTLE)).await;
        let mut slot = slot();
        if slot.as_ref().is_some_and(|k| k.since == since) {
            *slot = None;
        }
    });
}

#[cfg(test)]
#[path = "keep_test.rs"]
mod tests;
