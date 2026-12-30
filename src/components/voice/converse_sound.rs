//! The conversation's side of the native sound (`sound.rs`, machine#300). With one, a clip goes to the device and the
//! page is only told that there is a voice; without one, the page plays the clip and says when it is audible.

use std::{sync::atomic::Ordering, time::Instant};

use super::{Actor, Cmd, ConverseHandle, floor::audio_event, io::Speech};
use crate::voice::{
    sound::{Heard, Sound, Tell},
    types::ConverseEvent,
};

impl ConverseHandle {
    /// Gives the conversation its own microphone and speaker. `false`: they would not open, and the page has the sound.
    pub fn take_sound(&self, open: impl FnOnce(Tell) -> Result<Box<dyn Sound>, String>) -> bool {
        let tx = self.tx.clone();
        let tell: Tell = Box::new(move |h| {
            let _ = tx.send(match h {
                Heard::Mic(pcm) => Cmd::Pcm(pcm),
                Heard::Playing(on) => Cmd::Playing(on),
                Heard::Level(level) => Cmd::Loud(level),
            });
        });
        match open(tell) {
            Ok(sound) => self.tx.send(Cmd::Sound(sound)).is_ok(),
            Err(e) => {
                tracing::warn!("voice sound: the page has it: {e}");
                false
            }
        }
    }
}

impl Actor {
    pub(super) fn on_sound(&mut self, mut sound: Box<dyn Sound>) {
        if !self.stopping {
            sound.mute(self.muted);
            self.sound = Some(sound);
        }
    }

    /// The end: the devices close at once, the last words are still written.
    pub(super) fn on_stop(&mut self) {
        self.stopping = true;
        self.doing.halt(); // nobody would hear how it ended
        self.sound = None;
        self.drop_spec();
        self.drop_reply();
        self.flush_log();
        self.session.stop();
    }

    pub(super) fn on_mute(&mut self, on: bool) {
        self.muted = on;
        if let Some(sound) = self.sound.as_mut() {
            sound.mute(on);
        }
    }

    pub(super) fn on_playing(&mut self, on: bool) {
        self.playing = on;
        self.spoken.playing(on, Instant::now());
        let row = self.track.playing(on, Instant::now());
        self.logged(row);
        self.mic.playing(on);
        self.on_loud(0.0);
    }

    /// The page draws what the device plays.
    pub(super) fn on_loud(&self, level: f32) {
        if self.sound.is_some() {
            self.emit(ConverseEvent::Output { session: self.id, playing: self.playing, level });
        }
    }

    /// One clip of the reply leaves, in order.
    pub(super) fn send_clip(&mut self, turn: u32, seq: u32, speech: Speech) {
        if self.active.load(Ordering::Acquire) != self.id {
            return;
        }
        let Some(sound) = self.sound.as_mut() else { return self.emit(audio_event(self.id, turn, seq, &speech)) };
        let told = Speech { pcm: Vec::new(), sample_rate: speech.sample_rate };
        sound.play(speech);
        self.emit(audio_event(self.id, turn, seq, &told));
    }

    pub(super) fn hush(&mut self) {
        if let Some(sound) = self.sound.as_mut() {
            sound.stop();
        }
    }
}
