//! Runs that came by another door (a chat, an issue, a nightly job, a terminal). The clone leaves a ticket for each in this app's own
//! folder; the app takes the oldest while it rests. A ticket goes away when its run needs a person, has ended or was stopped by
//! somebody, so a run that was cut off by a quit is taken up again.

use std::{
    collections::HashMap,
    fs::{self, File},
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex, PoisonError},
    time::{Duration, Instant},
};

use super::{drive, validation::run_id};

/// How often the folder is looked at. It is one directory read.
const LOOK: Duration = Duration::from_secs(5);
/// How often a run that is being worked on is looked at.
const STEP: Duration = Duration::from_secs(2);
/// A limit, a sign-in or a lost line: the same step is tried again after this, and given up after [`TIMES`].
const REST: Duration = Duration::from_mins(30);
const TIMES: u32 = 6;
/// More than any ticket holds.
const TICKET_MAX: u64 = 4_096;

/// Runs that did not go on: since when, and how often.
static HELD: LazyLock<Mutex<HashMap<String, (Instant, u32)>>> = LazyLock::new(Mutex::default);

fn folder() -> Option<PathBuf> {
    Some(crate::settings::machine_dir().ok()?.join("studio-queue"))
}

/// The waiting runs, oldest first: a run's name begins with its time. The file's name must be the run it speaks of.
pub(super) fn tickets(dir: &Path) -> Vec<String> {
    let read = |path: &Path| -> Option<String> {
        let name = path.file_name()?.to_str()?.strip_suffix(".json")?;
        run_id(name).ok()?;
        if fs::symlink_metadata(path).ok().is_none_or(|m| !m.is_file() || m.len() > TICKET_MAX) {
            return None;
        }
        let ticket: serde_json::Value = serde_json::from_str(&fs::read_to_string(path).ok()?).ok()?;
        (ticket["run"].as_str() == Some(name)).then(|| name.to_owned())
    };
    let mut all: Vec<_> = fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e| read(&e.path())).collect();
    all.sort_unstable();
    all
}

/// How many runs wait for this app.
pub(super) fn waiting() -> u32 {
    u32::try_from(folder().map_or(0, |d| tickets(&d).len())).unwrap_or(u32::MAX)
}

/// The next step for a run that ended with `error`: keep its ticket for a later try, or let it go.
pub(super) fn keep(held: &mut HashMap<String, (Instant, u32)>, run: &str, error: Option<&str>, now: Instant) -> bool {
    let times = held.get(run).map_or(0, |h| h.1) + 1;
    if error.is_none() || times >= TIMES {
        held.remove(run);
        return false;
    }
    held.insert(run.to_owned(), (now, times));
    true
}

fn rested(run: &str) -> bool {
    HELD.lock().unwrap_or_else(PoisonError::into_inner).get(run).is_none_or(|h| h.0.elapsed() >= REST)
}

/// Takes the oldest ticket that is not resting, and works on its run until it needs a person.
pub(super) async fn pass(dir: &Path) {
    if drive::now().doing.is_some() {
        return;
    }
    let Some(run) = tickets(dir).into_iter().find(|r| rested(r)) else { return };
    // Two Kun apps can be open on one computer and share this folder. The lock ends with the app that holds it.
    let Ok(lock) = File::create(dir.join("lock")) else { return };
    if lock.try_lock().is_err() || drive::go(&run).is_err() {
        return;
    }
    let end = loop {
        tokio::time::sleep(STEP).await;
        let now = drive::now();
        if now.run.as_deref() != Some(&run) {
            break None;
        }
        if now.doing.is_none() {
            break now.error;
        }
    };
    let keep = keep(&mut HELD.lock().unwrap_or_else(PoisonError::into_inner), &run, end.as_deref(), Instant::now());
    if !keep && let Err(e) = fs::remove_file(dir.join(format!("{run}.json"))) {
        tracing::warn!("a ticket of the queue stays: {e}");
    }
}

/// Watches the folder for as long as the app is open.
pub(super) async fn watch() {
    let Some(dir) = folder() else { return };
    loop {
        tokio::time::sleep(LOOK).await;
        pass(&dir).await;
    }
}
