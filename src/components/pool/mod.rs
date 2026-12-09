//! pool — the shared compute pool. A machine that opted in lends its idle time for heavy jobs
//! (transcribe, render, encode); any machine can send one. Fixed templates only, never a Claude
//! run: see `params.rs`. The donor loop runs in the background while sharing is on; the requester
//! side is the commands below. Every call goes to kun; machines never talk to each other.

// Byte counts to f64 for the rules: far below 2^53.
#![allow(clippy::cast_precision_loss)]

mod actions;
mod background;
pub mod donor;
pub mod model;
pub mod params;
mod queries;
mod submit;
mod types;
mod watch;

pub use types::PoolError;

#[cfg(test)]
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};
#[cfg(test)]
use donor::Refused;
#[cfg(test)]
use submit::needs_for;
#[cfg(test)]
use crate::network::api::{Api, ApiError};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("pool")
        .invoke_handler(actions::handler())
        .setup(|_app, _api| {
            tauri::async_runtime::spawn(background::background());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
