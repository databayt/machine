//! The ear: one gate in front of both of a conversation's detectors that says, per 25 ms frame, speech or noise. The
//! detectors only measure loudness; a key click, a breath or a fan is as loud as a word. The gate runs once, in the
//! actor, and the same marks go to the actor's detector and to the session's (`Vad::push_marked`), because their loud
//! counts and piece numbers are compared (`converse_early.rs`, `Vad::merged`).
//!
//! The model (Silero, `ear_silero.rs`) clears its memory on every call and reads 512-sample windows, so each push
//! re-reads a rolling tail of the audio that ends at the newest frame. A frame is speech when the best window over it
//! passes a hysteresis: `START` to begin, `STAY` to go on. With no model, or any failure, no frame is judged and loudness
//! alone decides, as before the gate: never a dead microphone.

use super::session::vad::{FRAME, Mark};

#[path = "ear_learn.rs"]
pub mod learn;
#[path = "ear_voice.rs"]
pub mod voice;
#[path = "ear_pick.rs"]
pub mod pick;
#[path = "ear_store.rs"]
pub mod store;
#[path = "ear_who.rs"]
pub mod who;
#[cfg(feature = "voice")]
#[path = "ear_fetch.rs"]
pub mod fetch;
#[cfg(feature = "voice")]
#[path = "ear_who_model.rs"]
pub mod who_model;
#[cfg(feature = "voice")]
#[path = "ear_fbank.rs"]
pub mod fbank;
#[cfg(feature = "voice")]
#[path = "ear_print.rs"]
pub mod print;
#[cfg(feature = "voice")]
#[path = "ear_silero.rs"]
pub mod silero;

/// The model's window.
pub const WINDOW: usize = 512;
/// The audio re-read on each call (16 windows = 512 ms). Needs real recordings to confirm (`EVAL.md`).
pub const TAIL: usize = 16 * WINDOW;
/// A window's probability that opens speech, and the one that keeps it open.
pub const START: f32 = 0.5;
pub const STAY: f32 = 0.35;
/// Frames between looks for a model that was not on disk (80 = 2 s).
const RETRY: usize = 80;
/// Failed calls in a row after which the model is given up.
const FAILS: u32 = 3;
/// Frames the model sees per call at most, so a long push is read in steps no longer than the tail.
const STEP: usize = 8;

/// The speech model: a probability per 512-sample window of `pcm` (the last one zero-padded), or `None` on failure.
pub trait Net: Send {
    fn windows(&mut self, pcm: &[f32]) -> Option<Vec<f32>>;
}

/// What a look for the model found.
pub enum Load {
    /// Not there yet (it may be downloading).
    Wait,
    Ready(Box<dyn Net>),
    /// Broken: do not look again.
    Never,
}

pub type Loader = Box<dyn FnMut() -> Load + Send>;

/// A gate on its way into a (cloneable) config: the conversation takes it once.
#[derive(Clone, Default)]
pub struct Slot(std::sync::Arc<std::sync::Mutex<Option<Ear>>>);

impl Slot {
    #[must_use]
    pub fn of(ear: Ear) -> Self {
        Self(std::sync::Arc::new(std::sync::Mutex::new(Some(ear))))
    }

    /// The gate, or one that judges nothing when there was none or it was taken.
    #[must_use]
    pub fn take(&self) -> Ear {
        self.0.lock().ok().and_then(|mut g| g.take()).unwrap_or_else(Ear::off)
    }
}

pub struct Ear {
    abs_min: f32,
    cap: usize,
    loader: Option<Loader>,
    net: Option<Box<dyn Net>>,
    carry: Vec<f32>,
    tail: Vec<f32>,
    on: bool,
    fails: u32,
    since: usize,
}

impl Ear {
    /// No model: no frame is judged.
    #[must_use]
    pub fn off() -> Self {
        Self { abs_min: 0.0, cap: TAIL, loader: None, net: None, carry: Vec::new(), tail: Vec::new(), on: false, fails: 0, since: 0 }
    }

    /// A gate that asks `loader` for its model now and every two seconds until it is there. `abs_min` is the detector's
    /// absolute minimum level: frames under it cannot be loud, so a push of only those never runs the model.
    #[must_use]
    pub fn new(abs_min: f32, loader: Loader) -> Self {
        Self { abs_min, loader: Some(loader), since: RETRY, ..Self::off() }
    }

    /// Another tail length, a multiple of the window (the measurement tries several).
    #[must_use]
    pub fn with_tail(mut self, samples: usize) -> Self {
        self.cap = samples.max(STEP * FRAME).div_ceil(WINDOW) * WINDOW;
        self
    }

    /// Whether a model is loaded.
    #[must_use]
    pub fn ready(&self) -> bool {
        self.net.is_some()
    }

    /// Feeds samples (any length); returns one mark per whole frame they complete, as `Vad` counts them.
    pub fn push(&mut self, pcm: &[f32]) -> Vec<Mark> {
        self.carry.extend_from_slice(pcm);
        let whole = self.carry.len() / FRAME * FRAME;
        let frames: Vec<f32> = self.carry.drain(..whole).collect();
        let mut marks = Vec::with_capacity(whole / FRAME);
        for step in frames.chunks(STEP * FRAME) {
            marks.extend(self.step(step));
        }
        marks
    }

    fn look(&mut self, frames: usize) {
        self.since += frames;
        if self.net.is_none() && self.since >= RETRY {
            self.since = 0;
            match self.loader.as_mut().map(|l| l()) {
                Some(Load::Ready(net)) => self.net = Some(net),
                Some(Load::Never) => self.loader = None,
                Some(Load::Wait) | None => {}
            }
        }
    }

    /// The marks of up to `STEP` whole frames.
    #[allow(clippy::cast_precision_loss)]
    fn step(&mut self, new: &[f32]) -> Vec<Mark> {
        let n = new.len() / FRAME;
        self.look(n);
        if self.net.is_none() {
            return vec![Mark::Unjudged; n];
        }
        self.tail.extend_from_slice(new);
        let extra = self.tail.len().saturating_sub(self.cap);
        self.tail.drain(..extra);
        let loudest = new.chunks(FRAME).map(|f| (f.iter().map(|s| s * s).sum::<f32>() / FRAME as f32).sqrt()).fold(0.0, f32::max);
        if loudest <= self.abs_min {
            self.on = false;
            return vec![Mark::Noise; n];
        }
        let pad = (WINDOW - self.tail.len() % WINDOW) % WINDOW;
        let input: Vec<f32> = std::iter::repeat_n(0.0, pad).chain(self.tail.iter().copied()).collect();
        let probs = self.net.as_mut().and_then(|net| net.windows(&input)).filter(|p| p.len() == input.len() / WINDOW);
        let Some(probs) = probs else {
            self.fails += 1;
            if self.fails >= FAILS {
                (self.net, self.loader) = (None, None);
            }
            return vec![Mark::Unjudged; n];
        };
        self.fails = 0;
        (0..n).map(|k| self.frame(&probs, input.len() - (n - k) * FRAME)).collect()
    }

    /// The best window over the frame starting at `at`, through the hysteresis.
    fn frame(&mut self, probs: &[f32], at: usize) -> Mark {
        let p = probs[at / WINDOW..=(at + FRAME - 1) / WINDOW].iter().copied().fold(0.0, f32::max);
        self.on = p >= if self.on { STAY } else { START };
        if self.on { Mark::Speech } else { Mark::Noise }
    }
}

#[cfg(test)]
#[path = "ear_test.rs"]
mod tests;

#[cfg(test)]
#[cfg(feature = "voice")]
#[path = "ear_bench_test.rs"]
mod bench;
