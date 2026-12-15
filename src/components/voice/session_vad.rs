//! The energy VAD behind a streaming session: 25 ms frames of 16 kHz PCM, an adaptive noise floor,
//! and a piece that opens on speech and closes after a silence hangover (or a forced cut). Pure:
//! samples in, pieces and levels out, no clock, so tests and the bench drive it with synthetic audio.

/// 25 ms at 16 kHz.
pub const FRAME: usize = 400;
/// A signal this quiet on every sample is a dead or muted input, not a quiet room.
pub const DEAD: f32 = 1e-4;
/// The floor never rises past this, so a long stretch of speech cannot talk itself below the threshold.
const FLOOR_MAX: f32 = 0.02;
/// The floor starts no higher than this, so speech from the first frame still opens a piece.
const FLOOR_START_MAX: f32 = 0.005;
#[path = "session_run.rs"]
mod run;
pub use run::{Mark, RUN_GAP};

#[derive(Debug, Clone, Copy)]
pub struct VadConfig {
    /// Speech threshold is `floor * ratio`, never below `abs_min`.
    pub ratio: f32,
    pub abs_min: f32,
    /// Quiet frames in a row that end a piece (24 = 600 ms).
    pub hangover: usize,
    /// Loud frames a piece needs to count (10 = 250 ms); fewer is a blip and is dropped.
    pub min_speech: usize,
    /// A piece is cut here whatever is being said (25 s).
    pub max_piece: usize,
    /// Frames kept from before the speech began (200 ms).
    pub preroll: usize,
    /// Quiet frames kept after the last speech (200 ms).
    pub trail: usize,
    /// Dead frames in a row that raise `Silent` (80 = 2 s).
    pub dead_frames: usize,
    /// One `Out::Level` per this many frames (2 = 20 a second).
    pub level_every: usize,
    /// Quiet frames after which an open piece is offered early as `Out::Early` (10 = 250 ms); 0 = never. Must be
    /// below `hangover`.
    pub early: usize,
}

impl Default for VadConfig {
    fn default() -> Self {
        Self { ratio: 3.0, abs_min: 0.006, hangover: 24, min_speech: 10, max_piece: 25 * 16_000, preroll: 8, trail: 8, dead_frames: 80, level_every: 2, early: 0 }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum Out {
    Level(f32),
    /// A dead signal for `dead_frames` frames; raised once until sound returns.
    Silent,
    /// A finished piece of audio.
    Piece(Vec<f32>),
    /// The open piece as it stands, early in its closing pause (see [`Early`]).
    Early(Early),
}

/// The piece as it would close if the quiet lasted to the hangover, taken `VadConfig::early` quiet frames into the pause.
#[derive(Debug, Clone, PartialEq)]
pub struct Early {
    /// Exactly the samples `Out::Piece` carries when no speech comes before the hangover ends.
    pub piece: Vec<f32>,
    /// `Vad::loud()` when it was taken: any later loud frame makes this piece stale.
    pub loud: u64,
}

#[derive(Debug)]
pub struct Vad {
    cfg: VadConfig,
    carry: Vec<f32>,
    floor: Option<f32>,
    ring: std::collections::VecDeque<Vec<f32>>,
    buf: Vec<f32>,
    open: bool,
    speech: usize,
    quiet: usize,
    dead: usize,
    dead_raised: bool,
    level_sq: f32,
    level_n: usize,
    loud: u64,
    /// The hangover of the open piece when it was raised (`hold`); 0 = the configured one.
    limit: usize,
    /// A hold was used on the open piece: it is asked for once per piece.
    held: bool,
    /// The piece's loud-frame count when speech came back inside a hold's extra pause.
    resumed_at: Option<usize>,
    /// Pieces whose hold was spent on a pause that speech then broke: a detector with the plain hangover, fed the same
    /// audio, closed one more piece there (a resumed run that is only a blip does not count, it is not a piece there).
    merged: u64,
    run: run::Run,
}

impl Vad {
    #[must_use]
    pub fn new(cfg: VadConfig) -> Self {
        Self {
            cfg,
            carry: Vec::new(),
            floor: None,
            ring: std::collections::VecDeque::new(),
            buf: Vec::new(),
            open: false,
            speech: 0,
            quiet: 0,
            dead: 0,
            dead_raised: false,
            level_sq: 0.0,
            level_n: 0,
            loud: 0,
            limit: 0,
            held: false,
            resumed_at: None,
            merged: 0,
            run: run::Run::default(),
        }
    }

    /// Loud frames heard so far, ever. Two detectors fed the same audio agree on it at the same sample.
    #[must_use]
    pub fn loud(&self) -> u64 {
        self.loud
    }

    /// Quiet frames in a row at the end of the audio so far: 0 while the person is speaking.
    #[must_use]
    pub fn quiet(&self) -> usize {
        self.quiet
    }

    /// The room's level as the detector has it now.
    #[must_use]
    pub fn floor(&self) -> f32 {
        self.floor.unwrap_or(0.0)
    }

    /// Pieces whose hold was spent on a pause that speech then broke (see the field).
    #[must_use]
    pub fn merged(&self) -> u64 {
        self.merged
    }

    /// The open piece's pause is waited out for `frames` quiet frames instead of the configured hangover, this once: the
    /// listener thinks the person has not finished. Ignored when no piece is open, when one was held already, when the
    /// pause is already as long, or when the length limit could cut the piece first. The hold ends when the piece closes,
    /// or when speech comes back (the next pause is the plain one).
    pub fn hold(&mut self, frames: usize) {
        let room = self.buf.len() + frames.saturating_sub(self.quiet) * FRAME < self.cfg.max_piece;
        if self.open && !self.held && frames > self.cfg.hangover && self.quiet < self.cfg.hangover && room {
            (self.limit, self.held) = (frames, true);
        }
    }

    /// Quiet frames that end the open piece now.
    fn hangover(&self) -> usize {
        if self.limit > 0 { self.limit } else { self.cfg.hangover }
    }

    /// The longest near-continuous run of loud frames since the last call (and still going, if it is): the cut rule's
    /// measure of speech that goes on.
    pub fn take_peak(&mut self) -> usize {
        self.run.take_peak()
    }

    /// Feeds samples (any length); returns what the whole frames in them produced, in order.
    pub fn push(&mut self, samples: &[f32]) -> Vec<Out> {
        self.feed(samples, &[])
    }

    /// `push`, with one mark per whole frame the samples complete (`ear.rs`): noise is never loud, speech is at a
    /// lower level than an unjudged frame. A missing mark is unjudged, so a short slice never silences the microphone.
    pub fn push_marked(&mut self, samples: &[f32], marks: &[Mark]) -> Vec<Out> {
        self.feed(samples, marks)
    }

    fn feed(&mut self, samples: &[f32], marks: &[Mark]) -> Vec<Out> {
        self.carry.extend_from_slice(samples);
        let whole = self.carry.len() / FRAME * FRAME;
        let frames: Vec<f32> = self.carry.drain(..whole).collect();
        let mut out = Vec::new();
        for (i, frame) in frames.as_chunks::<FRAME>().0.iter().enumerate() {
            self.frame(frame, marks.get(i).copied().unwrap_or(Mark::Unjudged), &mut out);
        }
        out
    }

    /// The piece being spoken so far, once it is more than a blip.
    #[must_use]
    pub fn current(&self) -> Option<&[f32]> {
        (self.open && self.speech >= self.cfg.min_speech).then_some(self.buf.as_slice())
    }

    /// Ends the open piece (stop): what was said, without the long silence after it.
    pub fn flush(&mut self) -> Option<Vec<f32>> {
        let piece = self.close();
        self.carry.clear();
        piece
    }

    #[allow(clippy::cast_precision_loss)]
    fn frame(&mut self, frame: &[f32], mark: Mark, out: &mut Vec<Out>) {
        let energy: f32 = frame.iter().map(|s| s * s).sum();
        let rms = (energy / FRAME as f32).sqrt();
        self.level_sq += energy;
        self.level_n += 1;
        if self.level_n >= self.cfg.level_every {
            out.push(Out::Level((self.level_sq / (self.level_n * FRAME) as f32).sqrt()));
            (self.level_sq, self.level_n) = (0.0, 0);
        }
        if frame.iter().all(|s| s.abs() < DEAD) {
            self.dead += 1;
            if self.dead >= self.cfg.dead_frames && !self.dead_raised {
                self.dead_raised = true;
                out.push(Out::Silent);
            }
        } else {
            (self.dead, self.dead_raised) = (0, false);
        }
        let floor = *self.floor.get_or_insert(rms.min(FLOOR_START_MAX));
        // Loud and not speech (a fan, a click) is not loud here, so it lifts the floor like any noise.
        let loud = rms > mark.bar(floor, self.cfg.ratio, self.cfg.abs_min);
        // Down fast, up slowly; slower still while it is loud, so speech does not lift it but a noisy room does.
        let rate = if rms < floor { 0.5 } else if loud { 0.0002 } else { 0.05 };
        self.floor = Some((floor + (rms - floor) * rate).min(FLOOR_MAX));
        self.loud += u64::from(loud);
        self.run.frame(loud);
        if self.open {
            self.buf.extend_from_slice(frame);
            if loud {
                if self.limit > 0 && self.quiet >= self.cfg.hangover {
                    (self.resumed_at, self.limit) = (Some(self.speech), 0);
                }
                self.speech += 1;
                self.quiet = 0;
            } else {
                self.quiet += 1;
            }
            if let Some(early) = self.early() {
                out.push(Out::Early(early));
            }
            if self.quiet >= self.hangover() || self.buf.len() >= self.cfg.max_piece {
                let forced = self.quiet < self.hangover();
                if let Some(p) = self.close() {
                    out.push(Out::Piece(p));
                }
                // A forced cut keeps listening: the speech goes on in the next piece.
                self.open = forced;
            }
        } else {
            self.ring.push_back(frame.to_vec());
            if self.ring.len() > self.cfg.preroll {
                self.ring.pop_front();
            }
            if loud {
                self.open = true;
                self.buf = self.ring.drain(..).flatten().collect();
                (self.speech, self.quiet) = (1, 0);
            }
        }
    }

    /// The open piece, once, on the frame its pause reaches `cfg.early` quiet frames: only for a piece that counts, and
    /// never one the length limit could still cut before the hangover (a forced piece is not the early one).
    fn early(&self) -> Option<Early> {
        let c = &self.cfg;
        let left = c.hangover.saturating_sub(self.quiet);
        let safe = self.buf.len() + left * FRAME < c.max_piece;
        let due = c.early > 0 && c.early < c.hangover && self.quiet == c.early && self.speech >= c.min_speech;
        (self.open && due && safe).then(|| Early { piece: self.trimmed().to_vec(), loud: self.loud })
    }

    /// What `close` keeps of the buffer: the speech plus `trail` quiet frames.
    fn trimmed(&self) -> &[f32] {
        let cut = self.quiet.saturating_sub(self.cfg.trail) * FRAME;
        &self.buf[..self.buf.len().saturating_sub(cut)]
    }

    fn close(&mut self) -> Option<Vec<f32>> {
        let mut buf = std::mem::take(&mut self.buf);
        let kept = self.speech >= self.cfg.min_speech;
        if self.quiet > self.cfg.trail {
            buf.truncate(buf.len() - (self.quiet - self.cfg.trail) * FRAME);
        }
        let resumed = self.resumed_at.is_some_and(|at| self.speech - at >= self.cfg.min_speech);
        self.merged += u64::from(kept && resumed);
        (self.open, self.speech, self.quiet) = (false, 0, 0);
        (self.limit, self.held, self.resumed_at) = (0, false, None);
        self.ring.clear();
        kept.then_some(buf)
    }
}

#[cfg(test)]
#[path = "session_vad_test.rs"]
mod tests;
