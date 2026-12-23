//! Whether a transcript may be written into the note: only in a department whose data may leave. In a private
//! department the transcript is shown and never written; a class nobody could read counts as private. It reads what
//! the pack declares: the data policy (`pack/policy.rs`) opens who may read, not what is written.

use std::path::Path;

use crate::pack::{self, DataClass};

/// Only own data is saved; private data, or a class that could not be read (`None`), is not.
#[must_use]
pub(super) fn may_save(class: Option<DataClass>) -> bool {
    class == Some(DataClass::Own)
}

/// The data class of `dept` in the kun checkout at `kun`; `None` when the name cannot be a department's.
#[must_use]
pub(super) fn class_in(kun: &Path, dept: &str) -> Option<DataClass> {
    pack::meta_in(kun, dept).ok().map(|m| m.records)
}

/// The department a chat run would use now (settings against the profile), `None` when either cannot be read.
pub(super) fn department_now() -> Option<String> {
    let settings = crate::settings::load().ok()?;
    let resolved = crate::profile::current().ok()?;
    Some(crate::chat::department_for(
        &resolved.profile,
        &settings.department,
        None,
    ))
}

/// The class of the person's current department; `None` when it cannot be read.
#[must_use]
pub(super) fn class_now() -> Option<DataClass> {
    class_in(&pack::kun_dir().ok()?, &department_now()?)
}

#[cfg(test)]
#[path = "transcript_save_test.rs"]
mod tests;
