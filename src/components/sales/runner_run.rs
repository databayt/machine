//! The sales runner's hands: reads this computer for the gates, keeps the checkout current, starts
//! `node scripts/funnel/clock.mjs` with the secrets in its environment only, and kills the whole tree at the time limit.

use std::{
    path::{Path, PathBuf},
    process::Stdio,
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use tokio::process::Command;

use super::{
    queries,
    runner::{self, Computer, EVERY, FIRST_RUN, Hold, LastRun, RUN_LIMIT, Ready, SAME_CODE},
};
use crate::{
    agent::tools::proc::{self, Capture},
    profile::{self, OsStore},
};

const MAILBOX: &str = "sales@databayt.org";

/// The real computer. `dir` is the app's state folder.
pub(super) struct Here {
    pub(super) dir: PathBuf,
}

impl Computer for Here {
    fn windows(&self) -> bool {
        cfg!(windows)
    }

    fn switched_on(&self) -> bool {
        runner::switched_on(&self.dir)
    }

    fn runner_login(&self) -> Option<String> {
        profile::current().ok().filter(|r| r.profile.access.sales).map(|r| r.profile.login)
    }

    fn checkout(&self) -> Option<PathBuf> {
        let named = std::env::var_os("HOGWARTS_DIR").filter(|d| !d.is_empty()).map(PathBuf::from);
        let found = match named {
            Some(d) => vec![d],
            // Where the screen looks, else where Kun itself clones.
            None => dirs::home_dir().map(|h| h.join("hogwarts")).into_iter().chain(crate::repos::repos_root().ok().map(|r| r.join("hogwarts"))).collect(),
        };
        found.into_iter().find(|d| d.join("scripts/funnel/clock.mjs").is_file())
    }

    fn has_modules(&self, checkout: &Path) -> bool {
        // clock.mjs starts every script with `node --import tsx`.
        checkout.join("node_modules/tsx").is_dir()
    }

    fn node(&self) -> Option<PathBuf> {
        crate::driver::find_node(&crate::driver::search_dirs())
    }

    fn token(&self) -> Option<String> {
        crate::network::token::load().ok().flatten()
    }

    fn crm_key(&self) -> Option<String> {
        queries::twenty_key().ok()
    }

    fn mail_password(&self) -> Option<String> {
        crate::messages::service::creds(&OsStore, MAILBOX).ok().map(|c| c.password)
    }
}

/// The app's state folder (`KUN_HOME` honoured).
pub(super) fn state_dir() -> Option<PathBuf> {
    crate::pack::machine_dir().ok()
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

/// A real run fetches, and fast-forwards at most every half hour; a dry run touches nothing and judges what is there.
async fn same_code(checkout: &Path, dry: bool) -> Result<(), Hold> {
    static LAST_FF: Mutex<Option<Instant>> = Mutex::new(None);
    let read = || {
        let dir = checkout.to_owned();
        async move { tokio::task::spawn_blocking(move || crate::repos::code_state(&dir, &SAME_CODE)).await.ok().flatten() }
    };
    if !dry {
        crate::repos::fetch_main(checkout).await.map_err(|_| Hold::CodeUnknown)?;
        if let Some(state) = read().await {
            let due = {
                let mut last = LAST_FF.lock().unwrap_or_else(PoisonError::into_inner);
                let due = runner::may_fast_forward(state, last.map(|t| t.elapsed()));
                if due {
                    *last = Some(Instant::now());
                }
                due
            };
            if due && let Err(e) = crate::repos::fast_forward_main(checkout).await {
                tracing::info!("sales runner: the checkout was not fast-forwarded: {e}");
            }
        }
    }
    runner::judge(read().await)
}

/// How a child ended.
pub(super) struct Ended {
    pub(super) exit: Option<i32>,
    pub(super) timed_out: bool,
    /// Empty unless the output was asked for.
    pub(super) output: String,
}

/// The process and all it started. `taskkill /T` walks the tree while the parent still lives.
async fn kill_tree(pid: u32) {
    if cfg!(windows) {
        let mut kill = crate::quiet::hidden(Command::new("taskkill"));
        let _ = kill.args(["/PID", &pid.to_string(), "/T", "/F"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status().await;
    } else {
        proc::kill_group(pid).await;
    }
}

/// Runs `cmd` with no console window for at most `limit`. Without `capture` its output goes nowhere (the clock keeps its
/// own log).
pub(super) async fn run_child(cmd: Command, limit: Duration, capture: bool) -> Option<Ended> {
    let mut cmd = crate::quiet::hidden(cmd);
    let pipe = || if capture { Stdio::piped() } else { Stdio::null() };
    cmd.stdin(Stdio::null()).stdout(pipe()).stderr(pipe()).kill_on_drop(true);
    #[cfg(unix)]
    cmd.process_group(0);
    let mut child = cmd.spawn().ok()?;
    let out = Arc::new(Mutex::new(Capture::default()));
    let pumps = proc::pump_all(&mut child, &out);
    let (exit, timed_out) = if let Ok(status) = tokio::time::timeout(limit, child.wait()).await {
        (status.ok().and_then(|s| s.code()), false)
    } else {
        if let Some(pid) = child.id() {
            kill_tree(pid).await;
        }
        let _ = child.start_kill();
        let _ = child.wait().await;
        (None, true)
    };
    proc::drain(pumps, Duration::from_millis(500)).await;
    let output = out.lock().unwrap_or_else(PoisonError::into_inner).render();
    Some(Ended { exit, timed_out, output })
}

/// One run: the gates, then the clock. A real run is remembered; a dry one is not.
pub(super) async fn once(dir: &Path, dry: bool, capture: bool) -> Result<Ended, Hold> {
    let result = attempt(dir, dry, capture).await;
    if !dry && let Err(why) = &result {
        runner::save(dir, &LastRun { held: Some(*why), ..runner::load(dir) });
    }
    result
}

async fn attempt(dir: &Path, dry: bool, capture: bool) -> Result<Ended, Hold> {
    let here = Here { dir: dir.to_owned() };
    let Ready { login, checkout, node, secrets } = tokio::task::spawn_blocking(move || runner::gates(&here, dry)).await.map_err(|_| Hold::CouldNotStart)??;
    same_code(&checkout, dry).await?;
    let mut cmd = Command::new(node);
    cmd.args(runner::args(dry))
        .current_dir(&checkout)
        .env("PATH", crate::driver::run_path(&crate::driver::search_dirs()))
        .envs(runner::child_env(&login, &secrets));
    // An idle relaunch must not cut a send.
    let _busy = crate::health::brief();
    let started = LastRun { started_at: Some(now_ms()), ..LastRun::default() };
    if !dry {
        runner::save(dir, &started);
    }
    let mut ended = run_child(cmd, RUN_LIMIT, capture).await.ok_or(Hold::CouldNotStart)?;
    if !dry {
        runner::save(dir, &LastRun { ended_at: Some(now_ms()), exit: ended.exit, timed_out: ended.timed_out, ..started });
    }
    ended.output = runner::redact(&ended.output, &secrets);
    Ok(ended)
}

/// The app's loop: a first run after a minute, then every three. One task that awaits each run, so none overlaps.
pub(super) async fn forever() {
    let mut every = tokio::time::interval_at(tokio::time::Instant::now() + FIRST_RUN, EVERY);
    every.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    loop {
        every.tick().await;
        let Some(dir) = state_dir() else { continue };
        if let Err(why) = once(&dir, false, false).await {
            tracing::debug!("sales runner waits: {}", why.english());
        }
    }
}
