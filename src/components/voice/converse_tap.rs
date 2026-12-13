//! The tap between a conversation and its listener: it remembers the language the decoder reports for the last final
//! piece, and numbers the final jobs so the actor can time each turn from its own piece (`converse_clock.rs`).

use std::{
    collections::VecDeque,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU32, Ordering},
    },
};

use super::super::{
    session::{Job, Transcriber},
    types::VoiceError,
};

/// Wraps the real transcriber of a conversation's listening session.
pub(super) struct LangTap {
    inner: Arc<dyn Transcriber>,
    last: Mutex<Option<String>>,
    /// Final jobs seen so far: the number of the next piece.
    count: AtomicU32,
    /// Numbers of the pieces that will be answered by a `Final` or an `Error` (not the ones that decoded to nothing).
    heard: Mutex<VecDeque<u32>>,
}

impl LangTap {
    pub(super) fn new(inner: Arc<dyn Transcriber>) -> Self {
        Self { inner, last: Mutex::new(None), count: AtomicU32::new(0), heard: Mutex::new(VecDeque::new()) }
    }

    /// The language the decoder reported for the last final piece.
    pub(super) fn lang(&self) -> Option<String> {
        self.last.lock().ok().and_then(|l| l.clone())
    }

    /// The number of the piece the next `Final` / `Error` event answers.
    pub(super) fn next_piece(&self) -> Option<u32> {
        self.heard.lock().ok()?.pop_front()
    }
}

impl Transcriber for LangTap {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        let piece = (!job.draft).then(|| self.count.fetch_add(1, Ordering::SeqCst));
        let res = self.inner.transcribe(job);
        // The session answers a final job with `Final` or `Error` unless it decoded to no words: only those are queued.
        if let Some(n) = piece
            && !matches!(&res, Ok((text, _)) if text.is_empty())
            && let Ok(mut heard) = self.heard.lock()
        {
            heard.push_back(n);
        }
        let out = res?;
        if !job.draft && let Ok(mut last) = self.last.lock() {
            *last = Some(out.1.clone());
        }
        Ok(out)
    }
}
