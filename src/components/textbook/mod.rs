//! textbook — the textbook line for R&D > Curriculum: every book's nine stages, what waits for a person, and its actions.
//!
//! Both commands run kun's `textbook.mjs` with no shell and no AI. `textbook_list()` hands its JSON to the UI, which
//! parses it (`pure.ts`), so a field kun adds never breaks the tab. `textbook_act(action, id, verdict)` starts a book's
//! next step in the background, puts it first, pauses or resumes the nightly loop, or records what a person decided.
//! `textbook_materials(id)` reads the free links found for its lessons; `textbook_approve(id, chapter, drop)` publishes one
//! chapter's links without the ones the person took out.

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

mod actions;
mod validation;

pub use validation::{act_args, material_args};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("textbook").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "validation_test.rs"]
mod tests;
