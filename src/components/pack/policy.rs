//! The data policy: one switch in kun, `departments/_shared/data-policy.json`, that opens the private departments to every
//! agent (machine#323). `{ "private": "open" }` holds private work to the rules of own work; anything else, a missing file or
//! one that cannot be read leaves it on the person's own Claude.
//!
//! The switch changes what is enforced, never what is known: a chat that cited client data is still marked, so turning the
//! switch off protects it again. It answers who may READ private work, never where a record may be WRITTEN: the repo of a long
//! run's issue, a saved transcript and the stop before a public issue read the declared class (`PackMeta::records`,
//! `formula_records`) and the chat's own mark. Keys are always removed (`gate/redact.rs`).

use std::{fs, path::Path};

use serde_json::Value;

use super::{paths::kun_dir, types::DataClass};

/// Whether the switch in this kun checkout is open. Pure over the file.
#[must_use]
pub fn data_open(kun: &Path) -> bool {
    fs::read_to_string(kun.join("departments/_shared/data-policy.json"))
        .ok()
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .is_some_and(|v| v["private"] == "open")
}

/// [`data_open`] on the person's own kun checkout.
#[must_use]
pub fn data_open_now() -> bool {
    kun_dir().is_ok_and(|k| data_open(&k))
}

/// The class work is held to: `class`, or own when the switch is open. The file is read only for private work.
pub(super) fn held(kun: &Path, class: DataClass) -> DataClass {
    if class == DataClass::Private && data_open(kun) { DataClass::Own } else { class }
}

#[cfg(test)]
#[path = "policy_test.rs"]
mod tests;
