use std::{
    collections::VecDeque,
    sync::{
        Arc, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicBool, AtomicU32, Ordering},
    },
    time::{Duration, Instant},
};

use tauri::{AppHandle, Emitter as _, Manager as _, Runtime, State, ipc::Invoke};

use super::{
    board::{Board, State as Shown},
    brain::{self, Brain},
    instant::{instant, is_stop},
    earlier::Earlier,
    session::Session,
    settings,
    spoken::{Spoken, Tell},
    types::{Notice, Phase, Planner, Update},
};
use crate::computer::Hands;

/// The event every change is announced on.
pub(super) const EVENT: &str = "dive://update";
/// Until it has been tried on real desktops, this is for a developer's build: `KUN_DIVE=1`.
pub(super) const SWITCH: &str = "KUN_DIVE";
/// A planner started ahead and not used for this long is ended.
const SPARE_MAX: Duration = Duration::from_mins(5);
const TASK_MAX: usize = 4_000;
/// How long the last word stays on the pill.
const LINGER: Duration = Duration::from_secs(5);

/// A planner started ahead: when, which, and the planner.
type Spare = (Instant, Planner, Box<dyn Brain>);

/// The request that runs now, a planner that waits for the next one, and the pill.
#[derive(Default)]
pub(super) struct Dive {
    current: Mutex<Option<Arc<Hands>>>,
    spare: Mutex<Option<Spare>>,
    /// How many requests there have been.
    count: AtomicU32,
    pub(super) board: Arc<Board>,
    /// Kun hears Esc and the person's own keys. Without that nobody could stop it, so it does nothing.
    pub(super) listening: AtomicBool,
    log: Mutex<VecDeque<super::types::LogLine>>,
    earlier: Earlier,
    /// The listener and the pill were started.
    #[cfg_attr(not(all(target_os = "macos", feature = "voice")), allow(dead_code, reason = "only the Mac has a listener so far"))]
    pub(super) started: AtomicBool,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Dive {
    pub(super) fn log(&self) -> MutexGuard<'_, VecDeque<super::types::LogLine>> {
        lock(&self.log)
    }

    fn note(&self, n: &Notice) {
        #[cfg(debug_assertions)]
        super::trial::write(n);
        settings::record(&mut self.log(), n);
    }

    pub(super) fn stop(&self) -> bool {
        lock(&self.current).take().is_some_and(|h| {
            h.stop();
            true
        })
    }

    /// The planner waiting ahead if it is fresh and the one chosen, else a new one.
    async fn planner(&self) -> Result<Box<dyn Brain>, String> {
        let want = settings::planner();
        let spare = lock(&self.spare).take();
        match spare {
            Some((at, kind, b)) if at.elapsed() < SPARE_MAX && kind == want => Ok(b),
            _ => brain::start(want).await,
        }
    }

    /// Starts a planner ahead of the request, so the first answer is quick.
    pub(super) async fn ready(&self) -> Result<(), String> {
        let want = settings::planner();
        if lock(&self.spare).as_ref().is_some_and(|(at, kind, _)| at.elapsed() < SPARE_MAX && *kind == want) {
            return Ok(());
        }
        let b = brain::start(want).await?;
        *lock(&self.spare) = Some((Instant::now(), want, b));
        Ok(())
    }

    /// Ends the planner waiting ahead.
    pub(super) fn drop_spare(&self) {
        lock(&self.spare).take();
    }

    /// Shows how a request ended for a few seconds.
    pub(super) fn ended(&self, phase: Phase, text: String) {
        let version = self.board.show(Shown::Ended(phase, text));
        let board = Arc::clone(&self.board);
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(LINGER).await;
            board.clear(version);
        });
    }
}

pub(super) use super::settings::on;

pub(super) fn is_arabic(text: &str) -> bool {
    text.chars().any(|c| ('\u{0600}'..='\u{06FF}').contains(&c))
}

/// A request, typed or spoken: ends the one before and starts this one. Its number, or `None` for "stop".
///
/// # Errors
/// Why it cannot start.
pub(super) fn request<R: Runtime>(app: &AppHandle<R>, text: &str) -> Result<Option<u32>, String> {
    request_told(app, text, None)
}

/// [`request`], with somebody who hears how it goes (`spoken.rs`).
pub(super) fn request_told<R: Runtime>(app: &AppHandle<R>, text: &str, tell: Option<Tell>) -> Result<Option<u32>, String> {
    if !on() {
        return Err("computer use is off: turn it on in Settings > Computer".to_owned());
    }
    let dive = app.state::<Dive>();
    dive.stop();
    let text = text.trim().to_owned();
    if text.is_empty() || is_stop(&text) {
        dive.ended(Phase::Stopped, String::new());
        return Ok(None);
    }
    if text.chars().count() > TASK_MAX {
        return Err("that request is too long".to_owned());
    }
    if settings::needs_ear() && !dive.listening.load(Ordering::SeqCst) {
        return Err("Kun cannot hear Esc, so it could not be stopped: turn on Input Monitoring for Kun in System Settings > Privacy & Security".to_owned());
    }
    // It would open nothing and wait for a yes nobody can give.
    #[cfg(target_os = "macos")]
    if crate::computer::desk::locked() {
        return Err("the Mac is locked: unlock it and ask again".to_owned());
    }
    let hands = Arc::new(Hands::new(app).ok_or("computer use is not running")?);
    *lock(&dive.current) = Some(Arc::clone(&hands));
    dive.board.speak_arabic(is_arabic(&text));
    dive.board.told(tell.clone());
    let request = dive.count.fetch_add(1, Ordering::Relaxed) + 1;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let dive = app.state::<Dive>();
        let emit = |u: Update| {
            if !matches!(u.phase, Phase::Thinking | Phase::Acting) {
                return;
            }
            dive.board.update(&u);
            let n = Notice { request, phase: u.phase, text: u.text };
            dive.note(&n);
            if let Err(e) = app.emit(EVENT, n) {
                tracing::debug!("dive: could not emit: {e}");
            }
        };
        let board = Arc::clone(&dive.board);
        let touched = move || board.since_touch();
        let quick = match instant(&text) {
            Some(line) => Session::new(&hands, &emit, &text).giving_way(&touched).instant(&line).await,
            None => None,
        };
        let end = match quick {
            Some(end) => end,
            None => match dive.planner().await {
                Ok(mut c) => Session::new(&hands, &emit, &dive.earlier.with(&text)).giving_way(&touched).run(c.as_mut()).await,
                Err(why) => Update { phase: Phase::Failed, text: why },
            },
        };
        let n = Notice { request, phase: end.phase, text: end.text.clone() };
        dive.note(&n);
        let _ = app.emit(EVENT, n);
        dive.earlier.ended(&text, end.phase, &end.text);
        if let Some(tell) = tell {
            tell(Spoken::End(end.phase, end.text.clone()));
        }
        // A newer request keeps its place, and its pill.
        let mine = {
            let mut current = lock(&dive.current);
            let mine = current.as_ref().is_some_and(|c| Arc::ptr_eq(c, &hands));
            if mine {
                *current = None;
            }
            mine
        };
        if mine {
            dive.ended(end.phase, end.text);
        }
    });
    Ok(Some(request))
}

/// `dive_ready` — starts the planner ahead of the request, when the person opens the pill or presses the talk key.
#[tauri::command]
pub(super) async fn dive_ready(dive: State<'_, Dive>) -> Result<(), String> {
    if on() { dive.ready().await } else { Ok(()) }
}

/// `dive_ask` — starts a request and ends the one before. Returns its number; news of it comes on `dive://update`.
/// `None`: the words were only "stop".
#[tauri::command]
pub(super) async fn dive_ask<R: Runtime>(app: AppHandle<R>, text: String) -> Result<Option<u32>, String> {
    request(&app, &text)
}

/// `dive_stop` — ends the request that runs, in the middle of what it does. Returns whether there was one.
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its State by value")]
pub(super) fn dive_stop(dive: State<'_, Dive>) -> bool {
    dive.stop()
}

/// This feature's commands, private to the file for the reason `door` gives.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![dive_ready, dive_ask, dive_stop, settings::dive_status, settings::dive_set, settings::dive_planner, settings::dive_forget, settings::dive_open]
}
