//! What a conversation's listening session is made of, in one place: the conversation and the eval's `--stream` both build
//! it here, so the eval measures what ships (detection on, drafts off, early decode and hold on).

use std::sync::{Arc, atomic::AtomicU32};

use super::{
    super::{
        ear::Ear,
        session::{Listen, SessionConfig, Transcriber, vad::VadConfig},
    },
    EARLY_FRAMES, HANGOVER_FRAMES, hold,
    tap::LangTap,
};

/// The session config of a conversation. `hint` is the page's language: the conversation's first current language.
#[must_use]
pub fn session_config(id: u32, active: Arc<AtomicU32>, hint: Option<String>, hot_prompt: String) -> SessionConfig {
    let mut session = SessionConfig::new(id, active, hint, hot_prompt);
    session.vad.hangover = HANGOVER_FRAMES;
    session.vad.early = EARLY_FRAMES;
    session.hold = Some(Arc::new(hold::HoldLink::default()));
    // No drafts: the language check takes their place on the worker, and the screen never draws them.
    session.interims = false;
    session.listen = Some(Listen::default());
    session
}

/// `inner` as the conversation's listener hears it: the early decode is kept for the close and a trailing-off phrase asks
/// the detector to wait (the part of the tap that needs no brain). The eval runs this in place of the actor.
#[must_use]
pub fn listener(inner: Arc<dyn Transcriber>, session: &SessionConfig) -> Arc<dyn Transcriber> {
    Arc::new(LangTap::new(inner, None).with_hold(session.hold.clone()))
}

/// The speech gate of a conversation, and of the eval's `--stream` and `--ear`: the real model where there is one and
/// the build has it, else a gate that judges nothing.
#[must_use]
pub fn gate(vad: &VadConfig) -> Ear {
    #[cfg(feature = "voice")]
    return Ear::new(vad.abs_min, super::super::ear::silero::loader());
    #[cfg(not(feature = "voice"))]
    {
        let _ = vad;
        Ear::off()
    }
}

/// Whether `gate` will find its model file now (the eval says so in its header).
#[must_use]
pub fn gate_loads() -> bool {
    #[cfg(feature = "voice")]
    return super::super::ear::silero::ready();
    #[cfg(not(feature = "voice"))]
    false
}
