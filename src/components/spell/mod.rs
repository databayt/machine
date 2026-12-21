//! spell — an on-the-fly spelling fix for ordinary English typos in the composer.
//!
//! A small `SymSpell` (symmetric delete, edit distance 2) over the 30k most frequent English words, built lazily once;
//! 82k words and a tech list say what is already right.
//! The composer asks about one finished word; Rust answers with a fix only when it is sure (precision over recall).
//! Words in Arabic, in ALL CAPS, short, mixed-case or unknown-but-valid are left alone. Nothing leaves the computer.

mod actions;
mod corrector;
mod rules;

pub use corrector::{fix, is_real};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("spell")
        .invoke_handler(actions::handler())
        .setup(|_, _| {
            // Build the index off the main thread, so the first word is not the one that waits for it.
            std::thread::spawn(corrector::warm);
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
