//! What speech may leave this computer. A live conversation goes to the `ChatGPT` seat or to kun's talk route, and a
//! long dictation may go to a pool worker, so a department that works on private data gets neither: the rule of
//! `chat/clean.rs` and of every web seat. A class that cannot be read is refused too.

use std::path::Path;

use super::types::VoiceError;
use crate::pack::{self, DataClass};

/// Only own data may leave; private data, or a class nobody could read (`None`), stays.
#[must_use]
pub(super) fn may_leave(class: Option<DataClass>) -> bool {
    class == Some(DataClass::Own)
}

/// The rule of a live conversation: [`may_leave`], and never from a chat that holds client data (`private_chat`).
///
/// # Errors
/// [`VoiceError::PrivateLive`] or [`VoiceError::ClassUnknown`].
pub(super) fn live_verdict(class: Option<DataClass>, private_chat: bool) -> Result<(), VoiceError> {
    match class {
        None => Err(VoiceError::ClassUnknown),
        Some(_) if may_leave(class) && !private_chat => Ok(()),
        Some(_) => Err(VoiceError::PrivateLive),
    }
}

/// The data class of `dept` in the kun checkout at `kun`; `None` when the name cannot be a department's. A pack that
/// names no class is own data, as for every other guard.
#[must_use]
pub(super) fn class_in(kun: &Path, dept: &str) -> Option<DataClass> {
    pack::meta_in(kun, dept).ok().map(|m| m.data)
}

/// The class of the department the speech belongs to: the page's pick (the one the call is briefed and scoped
/// with), else the department a chat run resolves to.
fn class_of(pick: Option<&str>) -> Option<DataClass> {
    let kun = pack::kun_dir().ok()?;
    if let Some(dept) = pick {
        return class_in(&kun, dept);
    }
    let settings = crate::settings::load().ok()?;
    let resolved = crate::profile::current().ok()?;
    class_in(&kun, &crate::chat::department_for(&resolved.profile, &settings.department, None))
}

async fn class_for(dept: Option<&str>) -> Option<DataClass> {
    let pick = dept.map(str::trim).filter(|d| !d.is_empty()).map(str::to_owned);
    tokio::task::spawn_blocking(move || class_of(pick.as_deref())).await.ok().flatten()
}

/// Checks that a live conversation may start for `dept`, from a chat that is private or not.
///
/// # Errors
/// As [`live_verdict`].
pub async fn ensure_live(dept: Option<&str>, private_chat: bool) -> Result<(), VoiceError> {
    live_verdict(class_for(dept).await, private_chat)
}

/// Whether the dictated audio of `dept` may go to a remote speech engine (a pool worker).
pub(super) async fn audio_may_leave(dept: Option<&str>) -> bool {
    may_leave(class_for(dept).await)
}

#[cfg(test)]
#[path = "validation_test.rs"]
mod tests;
