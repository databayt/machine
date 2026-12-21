//! The microphone and Kun's voice in Rust (machine#300), on macOS and Windows with one path; elsewhere the page has them.
//! A conversation that takes it gets clean 16 kHz audio and hears from the device when Kun is audible; the page only draws.
//!
//! Three threads: the two device callbacks (`sound_device.rs`), which never lock, allocate or wait, and one engine
//! (`sound_engine.rs`), which queues the sentences (`sound_play.rs`) and takes Kun's own voice out of the microphone
//! (`sound_clean.rs`). Lock-free rings are all that passes between them.
//!
//! `voice.audio` in `voice.json` says who has the sound. The page is still the default, and it takes over whenever the
//! devices cannot be opened here.

use super::converse::io::Speech;

#[cfg(all(feature = "voice", any(target_os = "macos", windows, test)))]
#[path = "sound_clean.rs"]
mod clean;
#[cfg(all(feature = "voice", any(target_os = "macos", windows)))]
#[path = "sound_device.rs"]
mod device;
#[cfg(all(feature = "voice", any(target_os = "macos", windows, test)))]
#[path = "sound_engine.rs"]
mod engine;
#[cfg(all(feature = "voice", any(target_os = "macos", windows, test)))]
#[path = "sound_play.rs"]
mod play;
#[cfg(all(feature = "voice", any(target_os = "macos", windows, test)))]
#[path = "sound_wire.rs"]
mod wire;

/// A conversation's ears and mouth. Dropping it closes the devices.
pub trait Sound: Send {
    /// Plays `speech` after what is already queued.
    fn play(&mut self, speech: Speech);
    /// Stops at once (a 12 ms fade) and forgets the queue.
    fn stop(&mut self);
    /// Closes the microphone, or opens it again.
    fn mute(&mut self, on: bool);
}

/// What the sound tells the conversation.
#[derive(Debug, Clone, PartialEq)]
pub enum Heard {
    /// The next of the microphone, 16 kHz mono, without Kun's own voice.
    Mic(Vec<f32>),
    /// Kun became audible, or stopped being.
    Playing(bool),
    /// How loud Kun is now, 0 to 1, about 20 times a second.
    Level(f32),
}

pub type Tell = Box<dyn FnMut(Heard) + Send>;

/// Opens the computer's microphone and speakers.
///
/// # Errors
/// They could not be opened, or this build has no sound of its own.
pub fn open(tell: Tell) -> Result<Box<dyn Sound>, String> {
    #[cfg(all(feature = "voice", any(target_os = "macos", windows)))]
    return engine::open(Box::new(device::Devices::default()), tell);
    #[cfg(not(all(feature = "voice", any(target_os = "macos", windows))))]
    {
        drop(tell);
        Err("this build has no sound of its own".into())
    }
}
