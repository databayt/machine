//! The two seams of a conversation: the brain that writes the reply and the speaker that voices a sentence. Real
//! ones are `talk.rs` and `speaker.rs`; tests use fakes, so no model, network or microphone is needed.

use std::sync::{Arc, OnceLock, atomic::AtomicBool};

use crate::voice::{
    turnlog::KunTiming,
    types::{ChatTurn, ReplySource},
};

/// What a brain says while it answers.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BrainEvent {
    /// More reply text.
    Delta(String),
    /// The ask needs real work: the page sends `text` to the chat for `dept`.
    Handoff { dept: String, text: String },
    /// The turn is something to do on the person's computer. It carries no words: the person's own are used (`converse_doing.rs`).
    Computer,
    /// Where kun's server spent the time before the first word; only the real brain says it. Never spoken, never counted as words.
    Timing(KunTiming),
    /// The reply is complete.
    Done(ReplySource),
    /// Said once to the person; a `Done` still follows. `code` is why the turn failed (`talk_why.rs`), a word for the turn log.
    Error { code: &'static str, msg: String },
}

/// The `now` note of one conversation (what the video ledger on this Mac says): empty until it is built, set at most once in
/// the background. A turn reads it without waiting, so a turn made before it is ready carries none.
#[derive(Debug, Clone, Default)]
pub struct NowNote(Arc<OnceLock<String>>);

impl NowNote {
    pub fn set(&self, note: String) {
        let _ = self.0.set(note);
    }

    #[must_use]
    pub fn get(&self) -> Option<String> {
        self.0.get().cloned()
    }
}

/// One turn put to the brain.
#[derive(Debug, Clone)]
pub struct BrainRequest {
    pub text: String,
    /// `ar` or `en`.
    pub lang: String,
    /// The conversation before `text`, oldest first, at most 20.
    pub history: Vec<ChatTurn>,
    pub dept: Option<String>,
    pub repo: Option<String>,
    /// The sub-department and block the chat is on: kun searches there first, then wider (kun#449).
    pub sub: Option<String>,
    pub block: Option<String>,
    /// The ledger note of a Video conversation, when it was ready (kun's `now`).
    pub now: Option<String>,
    /// The short name of the screen the person is on (kun's `screen`), when the page gave one that fits.
    pub screen: Option<String>,
    /// The person's local time to the minute with its offset (kun's `time`), made when the request is built.
    pub time: Option<String>,
    /// The last messages of the open chat, oldest first, only while the privacy rule lets them go (kun's `chat`).
    pub chat: Vec<ChatTurn>,
    /// Kun can use the computer now (kun's `computer`), so the brain may answer [`BrainEvent::Computer`].
    pub computer: bool,
    /// Set when the turn is cancelled: stop reading and return.
    pub cancel: Arc<AtomicBool>,
}

/// Writes a reply, blocking on its own thread, one event at a time through `emit`.
pub trait Brain: Send + Sync + 'static {
    fn run(&self, req: &BrainRequest, emit: &mut dyn FnMut(BrainEvent));
}

/// One sentence of voice: mono 16-bit samples.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Speech {
    pub pcm: Vec<i16>,
    pub sample_rate: u32,
}

/// Voices one sentence, blocking. An empty `pcm` means nothing speakable.
pub trait Speaker: Send + Sync + 'static {
    /// # Errors
    /// A short reason the sentence could not be voiced (the page then shows text only).
    fn speak(&self, sentence: &str, lang: &str) -> Result<Speech, String>;
}
