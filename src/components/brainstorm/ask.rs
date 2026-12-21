use std::time::Instant;

use super::{
    account::note_account,
    backend::Backend,
    config::{ASK_TIMEOUT, LOAD_TIMEOUT, MAX_PROMPT_BYTES, POLL_EVERY, gap_for},
    eval::{ensure, eval_value},
    queries::{adapters_dir, find_seat, read_adapter},
    scripts::{send_script, status_from, status_script},
    settle::Settle,
    state::{SeatGuard, backend, state},
    thread_run,
    types::{ThreadAsk, WebError},
};
use crate::driver::Event;

pub(super) fn ask_error(e: &WebError) -> Event {
    Event::Error { message: e.to_string() }
}

/// Waits for a freshly created or reloading seat: the adapter is in the page and `ready()`. Ends early
/// with the login / limit message when the page says so.
pub(super) async fn wait_ready(b: &dyn Backend, id: &str, adapter: &str, name: &str) -> Result<(), WebError> {
    let started = Instant::now();
    let mut login_polls = 0_u32;
    while started.elapsed() < LOAD_TIMEOUT {
        if let Ok(v) = eval_value(b, id, status_script(adapter)).await {
            let st = status_from(&v);
            if let Some(limit) = st.limit {
                return Err(WebError::Page(format!("limit: {limit}")));
            }
            if st.adapter && st.ready && !st.needs_login {
                note_account(id);
                return Ok(());
            }
            login_polls = if st.adapter && st.needs_login { login_polls + 1 } else { 0 };
            if login_polls >= 3 {
                note_account(id);
                return Err(WebError::Page(format!("login: {name} needs you to sign in: open Brainstorm, {name}, and sign in once")));
            }
        }
        tokio::time::sleep(POLL_EVERY).await;
    }
    Err(WebError::Page(format!("{name} did not load: check the connection, or open Brainstorm, {name}")))
}

/// Sends `prompt` to the seat and waits for the final answer. With a `thread` the seat first moves to that
/// thread's conversation (a new one when it has none), and the exchange is saved once the answer has settled.
async fn ask_inner(b: &dyn Backend, id: &str, prompt: &str, thread: Option<&ThreadAsk>, emit: &mut (impl FnMut(Event) + Send)) -> Result<(), WebError> {
    if prompt.trim().is_empty() || prompt.len() > MAX_PROMPT_BYTES {
        return Err(WebError::BadPrompt);
    }
    let dir = adapters_dir(&crate::engine::kun_dir());
    let seat = find_seat(&dir, id)?;
    let adapter = read_adapter(&dir, id).ok_or_else(|| WebError::NoAdapter(seat.name.clone()))?;
    let active = thread_run::open(&seat, thread);
    let guard = SeatGuard::take_with(id, Instant::now(), gap_for(active.is_some()))?;
    emit(Event::Tool { id: None, parent: None, name: format!("{} (web)", seat.name), summary: None, line: None });
    if !guard.wait.is_zero() {
        tokio::time::sleep(guard.wait).await;
    }
    ensure(b, id, None)?;
    wait_ready(b, id, &adapter, &seat.name).await?;
    if let Some(active) = &active {
        thread_run::bind(b, &seat, &adapter, active).await?;
    }

    let before = eval_value(b, id, status_script(&adapter)).await?;
    let baseline = before["answer"].as_str().unwrap_or_default().to_owned();
    let reply = eval_value(b, id, send_script(&adapter, prompt)).await?;
    if reply["started"] != true {
        return Err(WebError::Page(reply["error"].as_str().unwrap_or("the page refused the prompt").to_owned()));
    }
    state().seats.entry(id.to_owned()).or_default().last_start = Some(Instant::now());

    let started = Instant::now();
    let mut settle = Settle::new(&baseline);
    while started.elapsed() < ASK_TIMEOUT {
        tokio::time::sleep(POLL_EVERY).await;
        let Ok(v) = eval_value(b, id, status_script(&adapter)).await else { continue };
        let job = &v["job"];
        if job["state"] == "fail" {
            return Err(WebError::Page(job["error"].as_str().unwrap_or("send failed").to_owned()));
        }
        let st = status_from(&v);
        if let Some(limit) = st.limit {
            return Err(WebError::Page(format!("limit: {limit}")));
        }
        if st.needs_login {
            return Err(WebError::Page(format!("login: {} signed you out: open Brainstorm, {}, and sign in", seat.name, seat.name)));
        }
        // The prompt must have left the box before an answer can count.
        if job["state"] != "sent" {
            continue;
        }
        if let Some(answer) = settle.feed(started.elapsed(), st.busy, v["answer"].as_str().unwrap_or_default()) {
            if let Some(active) = &active {
                thread_run::finish(b, &seat, &adapter, active, &answer).await;
            }
            emit(Event::Text { text: answer.clone() });
            emit(Event::Done { session: None, ok: true, result: Some(answer) });
            return Ok(());
        }
    }
    Err(WebError::Page(format!("{} did not finish in {} s", seat.name, ASK_TIMEOUT.as_secs())))
}

/// Runs one ask and reports it as driver events; every failure becomes an `error` event.
pub(super) async fn ask_events(b: &dyn Backend, id: &str, prompt: &str, emit: &mut (impl FnMut(Event) + Send)) {
    ask_threaded(b, id, prompt, None, emit).await;
}

/// [`ask_events`] for a turn of a thread (or none).
pub(super) async fn ask_threaded(b: &dyn Backend, id: &str, prompt: &str, thread: Option<&ThreadAsk>, emit: &mut (impl FnMut(Event) + Send)) {
    // Every seat run tells the readiness list how it ended: an answer, a sign-in or a limit.
    let mut watch = crate::chat::ready::Watch::default();
    let result = ask_inner(b, id, prompt, thread, &mut |e: Event| {
        watch.see(&e);
        emit(e);
    })
    .await;
    if let Err(e) = result {
        let event = ask_error(&e);
        watch.see(&event);
        emit(event);
    }
    watch.finish(&crate::chat::ready::seat_target(id));
}

/// The driver's door: runs `prompt` on seat `id` (`web:<id>`), emitting the same events as any driver.
/// Never raises the window: the seat is hidden unless the Brainstorm page is already showing it.
pub async fn run_seat(id: &str, prompt: &str, emit: impl FnMut(Event) + Send) {
    run_seat_in(id, prompt, None, emit).await;
}

/// [`run_seat`] for a turn of a home chat's thread: the seat keeps one conversation per thread, saved here.
pub async fn run_seat_in(id: &str, prompt: &str, thread: Option<&ThreadAsk>, mut emit: impl FnMut(Event) + Send) {
    let _busy = crate::health::busy(); // a silent update waits for the answer
    match backend() {
        Ok(b) => ask_threaded(b.as_ref(), id, prompt, thread, &mut emit).await,
        Err(e) => emit(ask_error(&e)),
    }
}
