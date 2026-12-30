//! space — who this Kun works for: databayt (nothing saved, the default), one person, or another company.
//!
//! An own space is a folder in the shape of kun's (`departments/<area>/`, `_shared/`), written from the person's own words,
//! and [`crate::pack::kun_dir`] answers with it while the space is on. So a chat reads the person's areas, starters and brief
//! the way it reads databayt's, and there is nothing of databayt's to leave out. The same switch closes the way to databayt:
//! [`crate::network::token::load`] has no key to give, memory lives in the space, and no issue is filed.
//!
//! A saved space that cannot be read counts as on ([`store::Saved::Damaged`]): someone who left databayt is never taken back
//! there by a broken file.

mod actions;
mod claude;
mod folder;
mod store;
mod types;
mod validation;

pub use claude::claude_flags;
pub use folder::write;
pub use store::{Saved, own, read_in, root, root_in, save_in};
pub use types::{Area, Space, SpaceError, SpaceKind};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("space").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
