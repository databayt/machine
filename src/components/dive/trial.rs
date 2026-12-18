//! A developer's build only: `KUN_DIVE_ASK="<request>"` runs one request when Kun starts, once it can hear Esc, and
//! every change of every request is written to `dive-run.log` in Kun's folder. So a request can be tried, and read
//! afterwards, without a person typing it in Kun's window.

use std::{io::Write as _, time::Duration};

use tauri::{AppHandle, Manager as _, Runtime};

use super::{actions::Dive, types::Notice};

const ASK: &str = "KUN_DIVE_ASK";
const LOG: &str = "dive-run.log";
/// How long to wait for the listener before giving up.
const WAIT: Duration = Duration::from_secs(20);

/// Appends one change to the log.
pub(super) fn write(n: &Notice) {
    let Ok(dir) = crate::pack::machine_dir() else { return };
    let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis());
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join(LOG)) {
        let _ = writeln!(f, "{at} #{} {:?} {}", n.request, n.phase, n.text.replace('\n', " / "));
    }
}

/// Runs the request named by the variable, if there is one.
pub(super) fn start<R: Runtime>(app: &AppHandle<R>) {
    let Some(text) = std::env::var(ASK).ok().filter(|t| !t.trim().is_empty()) else { return };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let started = std::time::Instant::now();
        while !app.state::<Dive>().listening.load(std::sync::atomic::Ordering::SeqCst) && started.elapsed() < WAIT {
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        let said = match super::actions::request(&app, &text) {
            Ok(n) => format!("asked: {text} -> request {n:?}"),
            Err(e) => format!("refused: {e}"),
        };
        write(&Notice { request: 0, phase: super::types::Phase::Thinking, text: said });
    });
}
