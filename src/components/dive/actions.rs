use std::{
    sync::{
        Arc, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicU32, Ordering},
    },
    time::{Duration, Instant},
};

use tauri::{AppHandle, Emitter as _, Manager as _, Runtime, State, ipc::Invoke};

use super::{
    brain_claude::Claude,
    instant::{instant, is_stop},
    prompt,
    session::Session,
    types::{Notice, Phase, Update},
};
use crate::computer::Hands;

/// The event every change is announced on.
pub(super) const EVENT: &str = "dive://update";
/// Until the question has a screen of its own, this is for a developer's build: `KUN_DIVE=1`.
const SWITCH: &str = "KUN_DIVE";
/// A planner started ahead and not used for this long is ended.
const SPARE_MAX: Duration = Duration::from_mins(5);
const TASK_MAX: usize = 4_000;

/// The request that runs now, and a planner that waits for the next one.
#[derive(Default)]
pub(super) struct Dive {
    current: Mutex<Option<Arc<Hands>>>,
    spare: Mutex<Option<(Instant, Claude)>>,
    /// How many requests there have been.
    count: AtomicU32,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Dive {
    fn stop(&self) -> bool {
        lock(&self.current).take().is_some_and(|h| {
            h.stop();
            true
        })
    }

    fn planner(&self) -> Result<Claude, String> {
        match lock(&self.spare).take() {
            Some((at, c)) if at.elapsed() < SPARE_MAX => Ok(c),
            _ => Claude::start(&prompt::system()),
        }
    }
}

fn on() -> bool {
    std::env::var(SWITCH).is_ok_and(|v| v == "1")
}

/// `dive_ready` — starts the planner ahead of the request, when the person opens the pill or presses the talk key.
#[tauri::command]
pub(super) async fn dive_ready(dive: State<'_, Dive>) -> Result<(), String> {
    if on() && lock(&dive.spare).as_ref().is_none_or(|(at, _)| at.elapsed() >= SPARE_MAX) {
        let c = Claude::start(&prompt::system())?;
        *lock(&dive.spare) = Some((Instant::now(), c));
    }
    Ok(())
}

/// `dive_ask` — starts a request and ends the one before. Returns its number; news of it comes on `dive://update`.
/// `None`: the words were only "stop".
#[tauri::command]
pub(super) async fn dive_ask<R: Runtime>(app: AppHandle<R>, dive: State<'_, Dive>, text: String) -> Result<Option<u32>, String> {
    if !on() {
        return Err("computer use is not switched on in this version".to_owned());
    }
    dive.stop();
    let text = text.trim().to_owned();
    if text.is_empty() || is_stop(&text) {
        return Ok(None);
    }
    if text.chars().count() > TASK_MAX {
        return Err("that request is too long".to_owned());
    }
    let hands = Arc::new(Hands::new(&app).ok_or("computer use is not running")?);
    *lock(&dive.current) = Some(Arc::clone(&hands));
    let request = dive.count.fetch_add(1, Ordering::Relaxed) + 1;
    tauri::async_runtime::spawn(async move {
        let emit = |u: Update| {
            if let Err(e) = app.emit(EVENT, Notice { request, phase: u.phase, text: u.text }) {
                tracing::debug!("dive: could not emit: {e}");
            }
        };
        let dive = app.state::<Dive>();
        let quick = match instant(&text) {
            Some(line) => Session::new(&hands, &emit, &text).instant(&line).await,
            None => None,
        };
        let end = match quick {
            Some(end) => end,
            None => match dive.planner() {
                Ok(mut c) => Session::new(&hands, &emit, &text).run(&mut c).await,
                Err(why) => Update { phase: Phase::Failed, text: why },
            },
        };
        emit(end);
        // A newer request keeps its place.
        let mut current = lock(&dive.current);
        if current.as_ref().is_some_and(|c| Arc::ptr_eq(c, &hands)) {
            *current = None;
        }
    });
    Ok(Some(request))
}

/// `dive_stop` — ends the request that runs, in the middle of what it does. Returns whether there was one.
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its State by value")]
pub(super) fn dive_stop(dive: State<'_, Dive>) -> bool {
    dive.stop()
}

/// This feature's commands, private to the file for the reason `door` gives.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![dive_ready, dive_ask, dive_stop]
}
