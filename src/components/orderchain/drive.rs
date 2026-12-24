//! The worker: asks the clone what comes next, does it, hands it back, until a person is needed. One run at a time in the app. A run
//! that was stopped, or cut off by a quit, goes on from the same step: the clone keeps it on disk and gives the same answer again.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex, MutexGuard, PoisonError},
    time::Duration,
};

use serde_json::Value;

use super::{
    runner,
    types::{LoopError, Now},
};

/// The longest story is written in under two minutes.
const MODEL_LIMIT: Duration = Duration::from_mins(10);
/// No line has near this many steps, even with every retry.
const TURNS_MAX: u32 = 40;

/// What the worker needs from outside: the clone's script and those who do the work. A stand-in in tests.
pub(super) trait Hands: Send + Sync + 'static {
    fn call(&self, args: Vec<String>, limit: Duration) -> impl Future<Output = Result<Value, LoopError>> + Send;
    fn model(&self, ask: &Value) -> impl Future<Output = Result<String, String>> + Send;
    fn pictures(&self, dir: &Path, seats: &[String]) -> impl Future<Output = Result<(), String>> + Send;
}

pub(super) struct Real;

impl Hands for Real {
    async fn call(&self, args: Vec<String>, limit: Duration) -> Result<Value, LoopError> {
        runner::run(args, limit).await
    }
    async fn model(&self, ask: &Value) -> Result<String, String> {
        let text = |k: &str| ask[k].as_str().unwrap_or_default();
        crate::driver::quick::answer(text("model"), text("effort"), text("system"), text("user").to_owned(), MODEL_LIMIT).await
    }
    async fn pictures(&self, dir: &Path, seats: &[String]) -> Result<(), String> {
        crate::door::bus::global().draw_pack(dir, seats).await
    }
}

/// The worker's state. `job` tells an older, stopped worker that its news is no longer wanted.
#[derive(Default)]
pub(super) struct Desk {
    now: Now,
    job: u64,
    dir: Option<PathBuf>,
    handle: Option<tokio::task::AbortHandle>,
}

static DESK: LazyLock<Mutex<Desk>> = LazyLock::new(Mutex::default);

fn desk() -> MutexGuard<'static, Desk> {
    DESK.lock().unwrap_or_else(PoisonError::into_inner)
}

/// What is happening, with the pictures counted now.
pub(super) fn now() -> Now {
    let (mut now, dir) = {
        let d = desk();
        (d.now.clone(), d.dir.clone())
    };
    if let Some(dir) = dir {
        now.done = drawn(&dir);
    }
    now
}

/// The pictures in a pack's folder, without the sheet they were drawn from.
pub(super) fn drawn(dir: &Path) -> u32 {
    let is_picture = |p: &Path| p.extension().is_some_and(|e| e == "png") && p.file_name().is_some_and(|n| n != "sheet.png");
    let n = fs::read_dir(dir).into_iter().flatten().flatten().filter(|e| is_picture(&e.path())).count();
    u32::try_from(n).unwrap_or(u32::MAX)
}

/// Starts on `run`, or goes on with it.
///
/// # Errors
/// [`LoopError::Busy`] while another run is worked on.
pub(super) fn go(run: &str) -> Result<(), LoopError> {
    let mut d = desk();
    if d.now.doing.is_some() {
        return Err(LoopError::Busy);
    }
    d.job += 1;
    d.now = Now { run: Some(run.to_owned()), doing: Some("model".to_owned()), turn: d.now.turn + 1, ..Now::default() };
    let (job, run) = (d.job, run.to_owned());
    let task = tauri::async_runtime::spawn(async move {
        let _busy = crate::health::busy(); // a silent update waits for the run
        let end = work(&Real, &run, |f| tell(job, f)).await;
        tell(job, |d| {
            d.now.doing = None;
            d.now.turn += 1;
            d.dir = None;
            d.now.error = end.err().map(|e| e.to_string());
        });
    });
    d.handle = Some(task.inner().abort_handle());
    Ok(())
}

fn tell(job: u64, f: impl FnOnce(&mut Desk)) {
    let mut d = desk();
    if d.job == job {
        f(&mut d);
    }
}

/// Stops the worker and whatever it started. The run stays where it was.
pub(super) fn stop() {
    let mut d = desk();
    if let Some(h) = d.handle.take() {
        h.abort();
    }
    d.job += 1;
    d.dir = None;
    d.now.doing = None;
    d.now.turn += 1;
}

/// The last try did not count: a limit, a lost line, a picture that is still missing.
fn broke(run: &Value) -> Option<String> {
    run["tries"].as_array()?.last()?["broke"].as_str().map(str::to_owned)
}

/// Nothing to gain from asking again at once.
fn blocked(why: &str) -> bool {
    ["limit:", "login:", "busy", "mac-only"].iter().any(|p| why.starts_with(p)) || why.contains("has restricted")
}

/// Does steps until a person is needed or the run ends.
///
/// # Errors
/// Why it stopped earlier: the clone's refusal, a limit, a sign-in, a failed render.
pub(super) async fn work<H: Hands>(hands: &H, run: &str, mut news: impl FnMut(Box<dyn FnOnce(&mut Desk) + Send>) + Send) -> Result<(), LoopError> {
    for _ in 0..TURNS_MAX {
        let a = hands.call(vec!["next".to_owned(), run.to_owned()], runner::QUICK).await?;
        let doing = a["do"].as_str().unwrap_or_default().to_owned();
        if !matches!(doing.as_str(), "model" | "pictures" | "render") {
            return Ok(());
        }
        let token = a["token"].as_str().unwrap_or_default();
        let mut give = vec!["give".to_owned(), run.to_owned(), "--token".to_owned(), token.to_owned()];
        let (pack, total) = (a["dir"].as_str().map(PathBuf::from), u32::try_from(a["count"].as_u64().unwrap_or(0)).unwrap_or(0));
        let shown = doing.clone();
        let dir = pack.clone();
        news(Box::new(move |d| {
            d.now.doing = Some(shown);
            d.now.turn += 1;
            d.now.total = total;
            d.now.done = 0;
            d.dir = dir;
        }));
        let mut why = None;
        match doing.as_str() {
            "model" => match hands.model(&a).await {
                Ok(reply) => fs::write(a["reply"].as_str().unwrap_or_default(), reply).map_err(|e| LoopError::Said(format!("the reply could not be saved: {e}")))?,
                Err(e) => {
                    give.extend(["--error".to_owned(), e.clone()]);
                    why = Some(e);
                }
            },
            "pictures" => why = draw(hands, &a, pack.as_deref()).await?,
            _ => {}
        }
        let limit = if doing == "render" { runner::RENDER } else { runner::QUICK };
        let after = hands.call(give, limit).await?;
        if let Some(said) = broke(&after) {
            return Err(LoopError::Said(why.unwrap_or(said)));
        }
    }
    Err(LoopError::Said("the loop did not come to an end".to_owned()))
}

/// Draws what is missing; one more pass when the seat only stumbled. `Some` says why pictures may still be missing.
async fn draw<H: Hands>(hands: &H, a: &Value, dir: Option<&Path>) -> Result<Option<String>, LoopError> {
    let dir = dir.ok_or_else(|| LoopError::Said("the clone named no folder for the pictures".to_owned()))?;
    if a["left"].as_u64() == Some(0) {
        return Ok(None);
    }
    let seats: Vec<String> = a["seats"].as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect();
    let mut why = hands.pictures(dir, &seats).await.err();
    if why.as_deref().is_some_and(|w| !blocked(w)) {
        why = hands.pictures(dir, &seats).await.err();
    }
    match why {
        // Nothing was tried, so there is nothing to hand back.
        Some(w) if w.starts_with("busy") || w == "mac-only" => Err(LoopError::Said(w)),
        other => Ok(other),
    }
}
