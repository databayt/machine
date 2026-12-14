//! The page's end of a live conversation (`ConverseHandle`) and the one conversation that is current (`CURRENT`):
//! starting a new one, or a dictation, cancels it.

use std::sync::{LazyLock, Mutex, mpsc::Sender};

use super::{super::session::SessionHandle, Cmd};

/// The page's end of a conversation.
#[derive(Clone)]
pub struct ConverseHandle {
    pub(super) tx: Sender<Cmd>,
    pub(super) session: SessionHandle,
    pub(super) look: super::screen::Look,
}

impl ConverseHandle {
    /// 16 kHz mono samples.
    pub fn feed(&self, pcm: Vec<f32>) {
        let _ = self.tx.send(Cmd::Pcm(pcm));
    }
    /// Whether reply audio is audible now; speech over it counts as barge-in only while `true`.
    pub fn playing(&self, on: bool) {
        let _ = self.tx.send(Cmd::Playing(on));
    }
    pub fn mute(&self, on: bool) {
        let _ = self.tx.send(Cmd::Mute(on));
    }
    /// The chat on screen changed: replaces the snapshot when the privacy rule allows, else clears it (`converse_screen.rs`).
    pub fn chat(&self, chat: Vec<super::super::types::ChatTurn>, private_chat: Option<bool>) {
        self.look.push_chat(chat, private_chat);
    }
    /// Cancel the reply in flight.
    pub fn interrupt(&self) {
        let _ = self.tx.send(Cmd::Interrupt);
    }
    /// End the session; `Closed` follows.
    pub fn stop(&self) {
        let _ = self.tx.send(Cmd::Stop);
    }
    /// Drop everything; no more events.
    pub fn cancel(&self) {
        self.session.cancel();
        let _ = self.tx.send(Cmd::Cancel);
    }
    /// The listening half, for the shared session slot (starting a dictation cancels it).
    #[must_use]
    pub fn session(&self) -> SessionHandle {
        self.session.clone()
    }
}

/// The one conversation that is current.
#[derive(Default)]
pub struct Current(Mutex<Option<(u32, ConverseHandle)>>);

impl Current {
    /// Makes `handle` current and cancels the conversation before it.
    pub fn set(&self, id: u32, handle: ConverseHandle) {
        if let Ok(mut cur) = self.0.lock()
            && let Some((_, old)) = cur.replace((id, handle))
        {
            old.cancel();
        }
    }
    /// Cancels the current conversation, if any (a dictation is starting).
    pub fn cancel_all(&self) {
        if let Ok(mut cur) = self.0.lock()
            && let Some((_, old)) = cur.take()
        {
            old.cancel();
        }
    }
    /// Runs `f` on session `id` when it is the current one.
    pub fn with(&self, id: u32, f: impl FnOnce(&ConverseHandle)) {
        if let Ok(cur) = self.0.lock()
            && let Some((cur_id, h)) = cur.as_ref()
            && *cur_id == id
        {
            f(h);
        }
    }
}

pub static CURRENT: LazyLock<Current> = LazyLock::new(Current::default);
