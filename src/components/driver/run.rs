use std::{path::Path, process::Stdio, time::Duration};

use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, BufReader, Lines},
    process::{Child, ChildStdout, Command},
    task::JoinHandle,
};

use super::{
    DriverError, DriverKind, Event, Job,
    args::{args_for, validate_extras},
    config::{DEFAULT_TIMEOUT_SECS, MAX_PROMPT_BYTES, SILENCE, STDERR_KEEP},
    keep,
    locate::{command_for, find_driver, own_session_markers, run_path, search_dirs},
    parse::{hermes_events, parse_line},
    pipe::{Pipe, piped},
};

/// A run that points claude at a proxy (`ANTHROPIC_BASE_URL` in its env) must not inherit another
/// `ANTHROPIC_*` variable or the telemetry switch from the app's own environment: a stray
/// `ANTHROPIC_API_KEY` would be sent to the proxy, and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`
/// breaks it. Returns the inherited names to drop; a normal run drops nothing.
pub(super) fn inherited_to_remove(job: &Job, inherited: impl Iterator<Item = String>) -> Vec<String> {
    if !job.driver.claude_like() || !job.env.iter().any(|(k, _)| k == "ANTHROPIC_BASE_URL") {
        return Vec::new();
    }
    inherited
        .filter(|k| k.starts_with("ANTHROPIC_") || k == "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC")
        .filter(|k| !job.env.iter().any(|(n, _)| n == k))
        .collect()
}

/// Runs a job to completion, calling `emit` for every event. Never panics on bad output.
///
/// # Errors
/// When the driver is missing, the job is invalid, the process cannot start, or it times out.
pub async fn run(job: &Job, mut emit: impl FnMut(Event) + Send) -> Result<(), DriverError> {
    let _busy = crate::health::busy(); // a silent update waits for the run
    // A seat records its own state (`web::run_seat`); an agent's run ends in a state here: a sign-in, usage-limit or
    // account error, or an answer, tells the readiness list.
    if job.driver == DriverKind::Web {
        return run_web(job, emit).await;
    }
    // Kun's own agent runs in this process: no CLI, so no sign-in state for the readiness list to learn from.
    if job.driver == DriverKind::Native {
        return crate::agent::drive::run(job, emit).await;
    }
    let mut watch = crate::chat::ready::Watch::default();
    let result = run_agent(job, |event| {
        watch.see(&event);
        emit(event);
    })
    .await;
    watch.finish(&crate::chat::ready::agent_target(job.driver));
    result
}



/// The last non-empty line of an agent's stderr, with credentials taken out (the redaction the gate uses).
#[must_use]
pub fn stderr_error(stderr: &str) -> Option<String> {
    let line = stderr.lines().map(str::trim).rev().find(|l| !l.is_empty())?;
    let (clean, _) = crate::gate::redact::redact(line);
    Some(clean.chars().take(400).collect())
}

/// A started agent and its ends.
struct Started {
    child: Child,
    lines: Lines<BufReader<ChildStdout>>,
    pipe: Option<Pipe>,
    stderr: Option<JoinHandle<String>>,
}

fn start(job: &Job) -> Result<Started, DriverError> {
    let bin = find_driver(job.driver, &search_dirs())
        .ok_or(DriverError::NotInstalled(job.driver.binary()))?;
    let mut args = args_for(job)?;
    if matches!(job.driver, DriverKind::Claude | DriverKind::Free) {
        // Here, where every run starts: a chat, a rewrite, or a Claude another agent called.
        let own = crate::space::claude_flags().map_err(|e| DriverError::Spawn(job.driver.binary(), e))?;
        args.splice(0..0, own);
    }
    if !Path::new(&job.cwd).is_dir() {
        return Err(DriverError::Invalid("cwd is not a folder"));
    }
    let (program, lead) = command_for(&bin);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    for key in inherited_to_remove(job, std::env::vars_os().filter_map(|(k, _)| k.into_string().ok())) {
        cmd.env_remove(key);
    }
    for key in own_session_markers() {
        cmd.env_remove(key);
    }
    // A Finder launch hands the app a bare PATH (`/usr/bin:/bin:…`), so the run's own tools (node,
    // ffmpeg, blender under /opt/homebrew/bin) were missing. Give it the same dirs the CLI was found in.
    cmd.env("PATH", run_path(&search_dirs()));
    let mut child = cmd
        .args(&lead)
        .args(&args)
        .current_dir(&job.cwd)
        // opencode believes PWD over its real folder, and the app's own PWD is `/`: it looked for the repo's files there.
        .env("PWD", &job.cwd)
        .envs(job.env.iter().map(|(k, v)| (k, v)))
        .stdin(if piped(job) { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| DriverError::Spawn(job.driver.binary(), e))?;

    let pipe = child.stdin.take().map(|stdin| Pipe::open(stdin, job));
    let stdout = child.stdout.take().ok_or(DriverError::Invalid("no stdout"))?;
    // At most 4 KB of stderr are kept, read beside stdout so a full pipe never stalls the agent; they are used only
    // when stdout stays empty (Hermes prints its sign-in error there).
    let stderr = child.stderr.take().map(|mut err| {
        tokio::spawn(async move {
            let mut kept = Vec::new();
            let _ = (&mut err).take(STDERR_KEEP).read_to_end(&mut kept).await;
            let _ = tokio::io::copy(&mut err, &mut tokio::io::sink()).await;
            String::from_utf8_lossy(&kept).into_owned()
        })
    });
    Ok(Started { child, lines: BufReader::new(stdout).lines(), pipe, stderr })
}

async fn run_agent(job: &Job, mut emit: impl FnMut(Event) + Send) -> Result<(), DriverError> {
    // The chat's own Claude may still be open from its last answer. One that ends without a word is started again.
    if let Some(open) = keep::take(job).await {
        open.pipe.next(&job.prompt);
        let again = Started { child: open.child, lines: open.lines, pipe: Some(open.pipe), stderr: None };
        if follow(job, again, true, &mut emit).await? {
            return Ok(());
        }
    }
    follow(job, start(job)?, false, &mut emit).await.map(|_| ())
}

/// Reads a run to its end. False only for a `reused` process that ended before it said anything.
async fn follow(job: &Job, agent: Started, reused: bool, emit: &mut (impl FnMut(Event) + Send)) -> Result<bool, DriverError> {
    let Started { mut child, mut lines, mut pipe, stderr: stderr_task } = agent;
    // A job that names its limit is cut at it; any other only when it goes silent.
    let quiet = job.timeout_secs.map_or(SILENCE, |s| Duration::from_secs(u64::from(s) + 1));
    let mut finished = false;
    // The chat this process can take the next message of, once it has answered with nothing left running.
    let mut keep_for: Option<String> = None;
    let read = async {
        let mut plain = String::new();
        let mut any_stdout = false;
        while let Some(line) = next_line(&mut lines, quiet).await? {
            any_stdout |= !line.trim().is_empty();
            if job.driver == DriverKind::Hermes {
                plain.push_str(&line);
                plain.push('\n');
                continue;
            }
            if pipe.as_mut().is_some_and(|p| p.take(&line)) {
                continue;
            }
            for event in parse_line(job.driver, &line) {
                finished |= matches!(event, Event::Done { .. } | Event::Error { .. });
                if let Event::Done { session: Some(id), ok: true, .. } = &event {
                    keep_for = Some(id.clone());
                }
                emit(event);
            }
            if finished {
                if keep_for.is_some() && pipe.as_ref().is_some_and(|p| !p.has_background()) {
                    return Ok(true);
                }
                keep_for = None;
                pipe = None; // the answer is complete: without this Claude would wait for a next message
            }
        }
        if reused && !any_stdout {
            return Ok(false);
        }
        let status = tokio::time::timeout(quiet, child.wait()).await.map_err(|_| DriverError::Silent(quiet.as_secs() / 60))?;
        let stderr_line = match (any_stdout, stderr_task) {
            // A background child of the agent can hold the pipe open: the wait is short.
            (false, Some(task)) => tokio::time::timeout(Duration::from_secs(2), task).await.ok().and_then(Result::ok).and_then(|t| stderr_error(&t)),
            _ => None,
        };
        if let Some(message) = stderr_line {
            emit(Event::Error { message });
        } else if job.driver == DriverKind::Hermes {
            let ok = status.is_ok_and(|s| s.success());
            for event in hermes_events(&plain) {
                emit(match event {
                    Event::Done { session, result, .. } => Event::Done { session, ok: ok && result.is_some(), result },
                    e => e,
                });
            }
        } else if !finished {
            let ok = status.is_ok_and(|s| s.success());
            emit(Event::Done {
                session: None,
                ok,
                result: None,
            });
        }
        Ok(true)
    };
    let said = match job.timeout_secs {
        Some(secs) => tokio::time::timeout(Duration::from_secs(u64::from(secs)), read).await.map_err(|_| DriverError::Timeout(secs))?,
        None => read.await,
    }?;
    if let (Some(session), Some(pipe)) = (keep_for, pipe) {
        keep::park(child, lines, pipe, session, job);
    }
    Ok(said)
}

/// The next line of a run's output, `None` at its end. An error when nothing came for `quiet`: the run is stuck.
async fn next_line<R: tokio::io::AsyncBufRead + Unpin>(lines: &mut tokio::io::Lines<R>, quiet: Duration) -> Result<Option<String>, DriverError> {
    tokio::time::timeout(quiet, lines.next_line()).await.map(|l| l.ok().flatten()).map_err(|_| DriverError::Silent(quiet.as_secs() / 60))
}

/// A job on a web seat: the page is asked (never raising the window) and its answer arrives as the
/// usual events. A bad job is rejected here; a failure on the page (limit, login, timeout) is an
/// `error` event, like any driver's.
async fn run_web(job: &Job, emit: impl FnMut(Event) + Send) -> Result<(), DriverError> {
    let seat = job.seat.as_deref().filter(|s| crate::brainstorm::valid_seat_id(s)).ok_or(DriverError::Invalid("web seat"))?;
    if job.prompt.trim().is_empty() {
        return Err(DriverError::Invalid("empty prompt"));
    }
    if job.prompt.len() > MAX_PROMPT_BYTES {
        return Err(DriverError::Invalid("prompt too large"));
    }
    if !job.extra_args.is_empty() {
        return Err(DriverError::Invalid("extra args are claude-only"));
    }
    validate_extras(job)?;
    let secs = job.timeout_secs.unwrap_or(DEFAULT_TIMEOUT_SECS);
    tokio::time::timeout(Duration::from_secs(u64::from(secs)), crate::brainstorm::run_seat_in(seat, &job.prompt, job.thread.as_ref(), emit))
        .await
        .map_err(|_| DriverError::Timeout(secs))
}

#[cfg(test)]
mod tests {
    use tokio::io::{AsyncBufReadExt as _, AsyncWriteExt as _, BufReader};

    use super::{Duration, DriverError, next_line};

    #[tokio::test]
    async fn a_run_that_keeps_talking_outlives_the_limit_and_a_silent_one_ends() {
        let (mut tx, rx) = tokio::io::duplex(64);
        let mut lines = BufReader::new(rx).lines();
        let quiet = Duration::from_millis(400);
        let writer = tokio::spawn(async move {
            for _ in 0..6 {
                tokio::time::sleep(Duration::from_millis(100)).await;
                tx.write_all(b"x\n").await.unwrap();
            }
            tx
        });
        for _ in 0..6 {
            assert_eq!(next_line(&mut lines, quiet).await.unwrap().as_deref(), Some("x"));
        }
        let tx = writer.await.unwrap();
        assert!(matches!(next_line(&mut lines, quiet).await, Err(DriverError::Silent(_))));
        drop(tx);
        assert!(next_line(&mut lines, quiet).await.unwrap().is_none());
    }
}
