//! delivery — per databayt repo, whether `main` is green or red and a few delivery numbers, read from kun's API.
//!
//! Show only: one GET of `/api/machine/delivery` with the machine's token (the `network` feature's transport), parsed
//! into the contract, then turned into a view the page draws as it is: red repos first, then by name, with how long
//! each red `main` has been red. A 404 means the endpoint is not deployed yet; any failure is one readable line.

mod actions;
mod types;
mod view;

pub use types::{DeliveryReport, DeliveryView};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("delivery").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
