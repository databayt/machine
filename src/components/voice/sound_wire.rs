//! What passes between the device callbacks and the engine: three lock-free rings and a few atomics. [`Output`] is the
//! whole of the output callback's work, so tests run the same code with no device.

use std::sync::{
    Arc,
    atomic::{AtomicBool, AtomicU32, AtomicUsize, Ordering},
};

use rtrb::{Consumer, Producer, RingBuffer};

/// How fast a cut voice falls to silence: long enough for no click.
const FADE_MS: u32 = 12;

#[derive(Default)]
pub(super) struct Wire {
    /// Cuts asked for and cuts done: the engine queues nothing while they differ.
    asked: AtomicU32,
    done: AtomicU32,
    /// The most frames one output callback wanted.
    block: AtomicUsize,
    /// A device is gone or its format changed: open again.
    broken: AtomicBool,
}

impl Wire {
    pub(super) fn cut(&self) {
        self.asked.fetch_add(1, Ordering::AcqRel);
    }
    pub(super) fn cutting(&self) -> bool {
        self.asked.load(Ordering::Acquire) != self.done.load(Ordering::Acquire)
    }
    pub(super) fn block(&self) -> usize {
        self.block.load(Ordering::Relaxed)
    }
    pub(super) fn break_off(&self) {
        self.broken.store(true, Ordering::Release);
    }
    pub(super) fn broken(&self) -> bool {
        self.broken.load(Ordering::Acquire)
    }
}

/// Holds the open devices.
pub(super) trait Keep: Send {
    /// Pauses the microphone or lets it run.
    fn mic(&self, on: bool);
}

/// The engine's end of an open microphone and speaker.
pub(super) struct Ports {
    pub(super) mic: Consumer<f32>,
    pub(super) mic_rate: u32,
    pub(super) out: Producer<f32>,
    pub(super) out_rate: u32,
    /// What the speaker was really given, silence too: the echo canceller's reference.
    pub(super) played: Consumer<f32>,
    pub(super) wire: Arc<Wire>,
    pub(super) keep: Box<dyn Keep>,
}

impl Ports {
    /// Frames queued for the speaker and not yet taken by it.
    pub(super) fn queued(&self) -> usize {
        self.out.buffer().capacity() - self.out.slots()
    }
}

/// Where devices come from.
pub(super) trait Room: Send {
    fn open(&mut self) -> Result<Ports, String>;
    /// The system's microphone or speaker is another one now.
    fn changed(&mut self) -> bool;
}

/// The device's end: the microphone's ring, and the output.
pub(super) fn rings(mic_rate: u32, out_rate: u32, keep: impl FnOnce(Producer<f32>, Output, Arc<Wire>) -> Result<Box<dyn Keep>, String>) -> Result<Ports, String> {
    // A second of each: the engine may be held up that long before anything is lost.
    let size = |rate: u32| usize::try_from(rate).unwrap_or(48_000);
    let (to_engine, mic) = RingBuffer::new(size(mic_rate));
    let (out, from_engine) = RingBuffer::new(size(out_rate));
    let (to_far, played) = RingBuffer::new(size(out_rate));
    let wire = Arc::new(Wire::default());
    let output = Output { ring: from_engine, played: to_far, wire: Arc::clone(&wire), fade: size(out_rate * FADE_MS / 1_000), left: None };
    let keep = keep(to_engine, output, Arc::clone(&wire))?;
    Ok(Ports { mic, mic_rate, out, out_rate, played, wire, keep })
}

pub(super) struct Output {
    ring: Consumer<f32>,
    played: Producer<f32>,
    wire: Arc<Wire>,
    fade: usize,
    /// Frames of the fade still to play while a cut is under way.
    left: Option<usize>,
}

impl Output {
    /// One callback: calls `put` for each of its `frames`.
    pub(super) fn fill(&mut self, frames: usize, mut put: impl FnMut(usize, f32)) {
        self.wire.block.fetch_max(frames, Ordering::Relaxed);
        let asked = self.wire.asked.load(Ordering::Acquire);
        if self.left.is_none() && asked != self.wire.done.load(Ordering::Relaxed) {
            self.left = Some(self.fade);
        }
        for i in 0..frames {
            let sample = self.next(asked);
            // A full ring only means the engine is held up: the canceller misses a little of its reference.
            let _ = self.played.push(sample);
            put(i, sample);
        }
    }

    #[allow(clippy::cast_precision_loss)] // a fade is a few hundred frames
    fn next(&mut self, asked: u32) -> f32 {
        let sample = self.ring.pop().ok();
        match self.left {
            None => sample.unwrap_or(0.0),
            Some(left) if left > 0 && sample.is_some() => {
                self.left = Some(left - 1);
                sample.unwrap_or(0.0) * left as f32 / self.fade as f32
            }
            Some(_) => {
                if let Ok(rest) = self.ring.read_chunk(self.ring.slots()) {
                    rest.commit_all();
                }
                self.left = None;
                self.wire.done.store(asked, Ordering::Release);
                0.0
            }
        }
    }
}
