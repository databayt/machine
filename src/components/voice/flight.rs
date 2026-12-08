use super::types::VoiceError;

/// Who is transcribing: at most one live draft at a time, and none while a final pass runs
/// (finals take priority; a draft that cannot start is dropped, never queued).
#[derive(Debug, Default)]
pub struct Flight {
    partial: std::sync::atomic::AtomicBool,
    finals: std::sync::atomic::AtomicUsize,
}

/// Held for the length of one pass; dropping it frees the slot.
pub enum Pass<'a> {
    Partial(&'a Flight),
    Final(&'a Flight),
}

impl Flight {
    /// A slot for a live draft, or [`VoiceError::PartialBusy`] when a draft or a final is running.
    ///
    /// # Errors
    /// [`VoiceError::PartialBusy`].
    pub fn partial(&self) -> Result<Pass<'_>, VoiceError> {
        use std::sync::atomic::Ordering::{AcqRel, Acquire};
        if self.finals.load(Acquire) > 0 || self.partial.swap(true, AcqRel) {
            return Err(VoiceError::PartialBusy);
        }
        // A final may have started between the check and the swap: it wins.
        if self.finals.load(Acquire) > 0 {
            self.partial.store(false, std::sync::atomic::Ordering::Release);
            return Err(VoiceError::PartialBusy);
        }
        Ok(Pass::Partial(self))
    }

    /// A final pass: never refused.
    #[must_use]
    pub fn final_pass(&self) -> Pass<'_> {
        self.finals.fetch_add(1, std::sync::atomic::Ordering::AcqRel);
        Pass::Final(self)
    }
}

impl Drop for Pass<'_> {
    fn drop(&mut self) {
        use std::sync::atomic::Ordering::Release;
        match self {
            Pass::Partial(f) => f.partial.store(false, Release),
            Pass::Final(f) => {
                f.finals.fetch_sub(1, std::sync::atomic::Ordering::AcqRel);
            }
        }
    }
}

pub(super) static FLIGHT: Flight = Flight { partial: std::sync::atomic::AtomicBool::new(false), finals: std::sync::atomic::AtomicUsize::new(0) };
