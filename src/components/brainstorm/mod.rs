//! brainstorm — the Brainstorm seats: ChatGPT, DeepSeek, GLM and Gemini open inside Kun, on the person's own
//! free accounts, and the rest of the app can ask them a question.
//!
//! **The sites.** Each seat is a native *child webview* of the `main` window (`Window::add_child`,
//! tauri's `unstable` feature), laid over the content box the Brainstorm page reports. It loads the
//! real site; nothing is proxied and no login is read: the person signs in once, inside the app.
//!
//! **Logins survive restarts.** macOS: every seat gets its own persistent `WKWebsiteDataStore`
//! (`data_store_identifier`, macOS 14+), a UUID derived from the seat id, so cookies, local storage and
//! IndexedDB stay on disk under `~/Library/WebKit/org.databayt.machine/WebsiteDataStore/<uuid>`. On macOS
//! 13 and older wry ignores the identifier and every seat shares the app's default persistent store (the
//! logins still survive, they are just not separated). Windows and Linux use `data_directory`:
//! `<machine dir>/web/<seat>` (`~/.kun/machine/web/<seat>`).
//!
//! **How a result comes back.** External sites get no Tauri IPC: the generated capability is local-only
//! (no `remote` urls), so a site calling `invoke` is refused, and navigation is limited to https.
//! Results instead flow the other way: Rust evaluates a script in the page with
//! `Webview::eval_with_callback`, which on macOS is `WKWebView.evaluateJavaScript`'s completion handler
//! (WebView2's `ExecuteScript` on Windows). The script runs synchronously and returns `JSON.stringify`
//! of its answer, so the page never has a channel to write to. A `send` is started (the adapter's
//! promise runs in the page) and then polled every second until the seat is idle and its last answer
//! has held still for three seconds. A script evaluated before the page finishes loading loses its
//! callback (wry queues it), so every evaluation has its own timeout and the loops simply retry.
//!
//! **The adapter** is kun's `<kun>/scripts/web/adapters/<id>.js` (index: `index.json`), a plain
//! idempotent page script that sets `window.__kunWeb`. It is injected as an initialization script
//! (every document) and re-evaluated when the page lost it. Missing adapters fail gracefully: the site
//! still opens for brainstorming, only `web_ask` / `web_status` / `web_transcript` say so.
//!
//! **Guardrails** (mirroring the headless side): one ask at a time per seat, at least 45 s between two
//! asks of a seat, a seat that says `limitHit()` ends the run with an `error` event starting `limit:`,
//! a seat that needs a login ends it with `login:`, and a background ask never raises the window: the
//! seat's webview is created off-screen and hidden unless the Brainstorm page is already showing it.
//!
//! **Signing in by itself** (`signin.rs`, databayt/machine#136): `web_signin` fills a seat's login from the
//! macOS Keychain through the adapter's `loginStep`, and finishes an emailed code with kun's `mail-code.sh`.
//! It is the one place a login is read; the secret never leaves that file (no log, no error, no result).
//!
//! **Threads** (databayt/machine#140): an ask that carries a home chat's thread id keeps one conversation per thread.
//! The seat is sent to the thread's saved address (a new conversation when it has none) before the prompt, the
//! address is read back once the answer settles, and both sides are saved under `~/.kun/machine/seat-threads/<id>.json`
//! (`thread.rs`, `thread_run.rs`, `thread_url.rs`). A turn of a thread waits 10 s between asks, not 45 s.
//!
//! Commands: `web_seats`, `web_open`, `web_hide`, `web_close`, `web_status`, `web_transcript`,
//! `web_ask`, `web_signin`, `web_back`, `web_start_over`, `seat_threads`, `seat_thread`. The driver (`DriverKind::Web`, `driver::run`) calls [`run_seat`] with the same events.

// Brand names (ChatGPT, DeepSeek, IndexedDB) are prose here, not code.
#![allow(clippy::doc_markdown)]

pub mod seats;
mod account;
mod actions;
mod ask;
mod back;
mod backend;
mod config;
mod eval;
mod queries;
mod scripts;
mod settle;
mod signin;
mod signin_rules;
mod state;
mod tasks;
mod thread;
mod thread_cmd;
mod thread_run;
mod thread_url;
mod types;
mod validation;
mod voice;
mod voice_cmd;
mod voice_diag;
mod voice_page;

pub use account::status_state;
pub use ask::{run_seat, run_seat_in};
pub use voice_diag::probe as voice_probe;
pub use backend::store_id;
pub use config::{ASK_TIMEOUT, MAX_PROMPT_BYTES, MIN_GAP, STABLE_FOR, THREAD_GAP};
pub use thread::{is_fresh, valid_thread_id};
pub use queries::{adapters_dir, known_seat_ids, load_index, seat_infos};
pub use scripts::{
    TASK_STATE_SCRIPT, account_script, decode_result, init_script, send_script, status_from, status_script, task_step_script,
    transcript_script,
};
pub use settle::{Settle, gap_wait};
pub use tasks::{seat_busy, bring_to_front, close_task, eval_task, hide_task, open_task, open_task_for, open_task_in, place_task};
pub use backend::task_label;
pub use types::{Rect, Seat, SeatInfo, SeatList, SeatStatus, SeatThread, SeatThreadSummary, SeatTurn, SigninResult, TaskPage, ThreadAsk, Turn, WebError};
pub use validation::{
    allowed_navigation, page_url_ok, parse_index, parse_page_url, parse_task_index, valid_page_id, valid_seat_id, valid_task_id,
};

use std::sync::Arc;

use state::BACKEND;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("brainstorm")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            let _ = BACKEND.set(Arc::new(app.clone()));
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
#[cfg(test)]
#[path = "signin_test.rs"]
mod signin_tests;
#[cfg(test)]
#[path = "thread_test.rs"]
mod thread_tests;
