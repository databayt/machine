//! ondevice — the second reader of a new chat's first message: a small model (MiniCPM5-2B) on this computer, an optional
//! download. The first reader is Haiku on kun's server (`front/`). Settings → "Quick read" chooses between them: `local` and
//! `both` use this model first; `haiku` (the default) uses it only when Haiku is not connected, and only if it is installed and fit.
//!
//! Nothing is downloaded until the person asks. The runner (`llama-server`, llama.cpp b13056) and the model come down in
//! the background, resumably; a model file already in `~/.kun/machine/models` is adopted, never changed. Everything this
//! feature puts on disk is in `~/.kun/machine/llama` (and the model, when it downloaded it); Remove deletes only that.
//! The server starts on the first call and stops with the app; a failure of any kind is a reason, never an error to the
//! chat: a send is never lost or blocked.
//!
//! Layout: `catalog` what and where · `fetch` the resumable download · `unpack` the safe archive reader · `serve` the
//! supervised server and its calls · `prompt` kun's prompts and checks, ported · `fit` can this computer carry it.

pub mod catalog;
pub mod fetch;
pub mod fit;
pub mod prompt;
pub mod report;
pub mod serve;
pub mod unpack;

mod actions;
mod auto;
mod install;
mod status;
mod store;

pub use actions::{local_chat, local_report, uses_local};
pub use install::{InstallError, Plan, check_fit, install_files};
pub use status::{RunView, Status, status_of};
pub use store::{Manifest, remove_files};

#[cfg(test)]
use std::{
    fs,
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

#[cfg(test)]
use catalog::{Asset, Dirs, MODEL_SIZE, server_name};
#[cfg(test)]
use fetch::FetchError;
#[cfg(test)]
use store::{file_len, read_manifest, runner_binary, write_manifest};
#[cfg(test)]
use crate::settings::FrontMode;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

use crate::model::supervise::SUPERVISOR;

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("ondevice")
        .invoke_handler(actions::handler())
        .setup(|_app, _api| {
            // A while after the app is up, so it never competes with the start; a computer that was asked, or has no room, does nothing.
            tauri::async_runtime::spawn(async {
                tokio::time::sleep(std::time::Duration::from_secs(30)).await;
                actions::auto_install().await;
            });
            Ok(())
        })
        .on_event(|_app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                SUPERVISOR.stop(serve::CHILD);
            }
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
