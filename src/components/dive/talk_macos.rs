//! macOS: hold fn and talk, from any app. One thread listens to the keyboard and the mouse for as long as Kun runs:
//! fn held alone opens the microphone, letting go turns the words into a request, Esc twice stops everything, and the
//! person's own typing and clicking go first. The pill is drawn on the main thread.

use std::{
    sync::{Arc, atomic::Ordering, mpsc::RecvTimeoutError},
    thread,
    time::{Duration, Instant},
};

use tauri::{AppHandle, Manager as _, Runtime};

use super::{
    actions::{self, Dive, is_arabic},
    board::{Board, State},
    mic::{self, Recording},
    pill_macos,
    takeover::{Signal, Takeover},
    tap_macos::{self, Heard},
    types::Phase,
};

/// Wait this long before trying a listener again.
const RETRY: Duration = Duration::from_secs(3);
/// How often a listener that hears nothing checks that Input Monitoring is still on.
const CHECK: Duration = Duration::from_secs(2);

/// Gives the board its pill and starts listening.
pub(super) fn start<R: Runtime>(app: &AppHandle<R>) {
    if app.state::<Dive>().started.swap(true, Ordering::SeqCst) {
        return;
    }
    let board = Arc::clone(&app.state::<Dive>().board);
    let (h, b) = (app.clone(), Arc::clone(&board));
    board.draw_with(Box::new(move |view| {
        let (b, stop) = (Arc::clone(&b), h.clone());
        let _ = h.run_on_main_thread(move || pill_macos::show(view.as_ref(), || Box::new(move |yes| press(yes, &b, &stop))));
    }));
    crate::computer::set_person(app, board);
    let app = app.clone();
    if let Err(e) = thread::Builder::new().name("dive-talk".into()).spawn(move || keep_listening(&app)) {
        tracing::warn!("dive: no listening thread: {e}");
    }
}

fn press<R: Runtime>(yes: bool, board: &Board, app: &AppHandle<R>) {
    let answered = if yes { board.yes() } else { board.no() };
    if !answered && !yes {
        stop(app);
    }
}

fn stop<R: Runtime>(app: &AppHandle<R>) {
    let dive = app.state::<Dive>();
    dive.stop();
    crate::computer::stop_all(app);
    dive.ended(Phase::Stopped, String::new());
}

fn keep_listening<R: Runtime>(app: &AppHandle<R>) {
    let dive = app.state::<Dive>();
    if !tap_macos::allowed() {
        tap_macos::ask();
    }
    loop {
        // macOS lets the listener start without Input Monitoring and then passes it no keys: Esc would never
        // arrive, so Kun does not count as listening until the permission is on.
        if !tap_macos::allowed() {
            thread::sleep(RETRY);
            continue;
        }
        match tap_macos::listen() {
            Ok(heard) => {
                dive.listening.store(true, Ordering::SeqCst);
                follow(app, &heard);
                dive.listening.store(false, Ordering::SeqCst);
                // Nobody could stop what runs now.
                stop(app);
            }
            Err(e) => tracing::debug!("dive: {e}"),
        }
        thread::sleep(RETRY);
    }
}

fn follow<R: Runtime>(app: &AppHandle<R>, heard: &std::sync::mpsc::Receiver<Heard>) {
    let (start, mut takeover, mut recording) = (Instant::now(), Takeover::default(), None::<Recording>);
    let board = Arc::clone(&app.state::<Dive>().board);
    loop {
        let wait = takeover.due().map_or(CHECK, |d| d.saturating_sub(start.elapsed()).min(CHECK));
        let signal = match heard.recv_timeout(wait) {
            Ok((_, true)) => None,
            Ok((input, false)) => takeover.see(input, start.elapsed()),
            // The permission was taken away: nothing more will arrive.
            Err(RecvTimeoutError::Timeout) if !tap_macos::allowed() => return,
            Err(RecvTimeoutError::Timeout) => takeover.tick(start.elapsed()),
            Err(RecvTimeoutError::Disconnected) => return,
        };
        match signal {
            Some(Signal::TalkStart) if actions::on() => recording = listen(app, &board),
            Some(Signal::TalkEnd) => {
                if let Some(r) = recording.take() {
                    heard_all(app, r.finish());
                }
            }
            Some(Signal::TalkCancel) => {
                recording = None;
                board.show(State::Idle);
            }
            Some(Signal::Stop) => {
                recording = None;
                stop(app);
            }
            Some(Signal::Took) => board.touch(),
            Some(Signal::Lost) => return,
            // A talk key while computer use is off means nothing.
            Some(Signal::TalkStart | Signal::Moved) | None => {}
        }
    }
}

fn listen<R: Runtime>(app: &AppHandle<R>, board: &Board) -> Option<Recording> {
    let dive_app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = dive_app.state::<Dive>().ready().await {
            tracing::debug!("dive: no planner ahead: {e}");
        }
    });
    crate::voice::hear::warm();
    match Recording::start() {
        Ok(r) => {
            board.show(State::Listening);
            Some(r)
        }
        Err(e) => {
            app.state::<Dive>().ended(Phase::Failed, e);
            None
        }
    }
}

fn heard_all<R: Runtime>(app: &AppHandle<R>, (samples, rate): (Vec<f32>, u32)) {
    let dive = app.state::<Dive>();
    if mic::is_dead(&samples) {
        dive.ended(Phase::Failed, "Kun may not use the microphone: turn it on in System Settings > Privacy & Security > Microphone".to_owned());
        return;
    }
    dive.board.show(State::Hearing);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let dive = app.state::<Dive>();
        match crate::voice::hear::hear(&samples, rate).await {
            Ok(t) => {
                dive.board.speak_arabic(is_arabic(&t.text));
                if let Err(e) = actions::request(&app, &t.text) {
                    dive.ended(Phase::Failed, e);
                }
            }
            Err(e) => dive.ended(Phase::Failed, e.to_string()),
        }
    });
}
