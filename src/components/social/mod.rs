//! social — the Marketing department's gear tabs (Queue, Post, Calendar, Draft, Media, Measure), read and written through kun.
//!
//! Every call goes to kun's `/api/machine/social/*` routes with the machine's bearer token (the network feature's client);
//! kun holds the page tokens and writes the ledger, so nothing here touches a channel directly. Bodies and answers pass through
//! as JSON values: kun's zod schemas are the source of truth, and this side only refuses what is plainly wrong before a request
//! leaves (a bad id, an empty or over-long text, too many media). Nothing is stored or logged: a draft, a post and its links
//! live in the one answer asked for.

mod actions;
mod config;
pub mod remote;
mod types;
mod validation;
mod watch;

pub use config::{DISMISS_REASONS, MAX_BRIEF, MAX_CHANNELS, MAX_INSTRUCTION, MAX_MEDIA, MAX_NOTE, MAX_TEXT, MAX_URL};
pub use types::SocialError;
pub use validation::{check_ads_op, check_approve, check_dismiss, check_draft, check_post, check_queue_op, check_refine, valid_id, valid_name, valid_slot};
use validation::bad;

#[cfg(test)]
use serde_json::Value;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("social").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
