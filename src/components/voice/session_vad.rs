//! The energy VAD behind a streaming session: 25 ms frames of 16 kHz PCM, an adaptive noise floor,
//! and a piece that opens on speech and closes after a silence hangover (or a forced cut). Pure:
//! samples in, pieces and levels out, no clock, so tests and the bench drive it with synthetic audio.

/// 25 ms at 16 kHz.
pub const FRAME: usize = 400;
/// A signal this quiet on every sample is a dead or muted input, not a quiet room.
const DEAD: f32 = 1e-4;
/// The floor never rises past this, so a long stretch of speech cannot talk itself below the threshold.
const FLOOR_MAX: f32 = 0.02;
/// The floor starts no higher than this, so speech from the first frame still opens a piece.
const FLOOR_START_MAX: f32 = 0.005;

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
}

impl Default for VadConfig {
    fn default() -> Self {
        Self { ratio: 3.0, abs_min: 0.006, hangover: 24, min_speech: 10, max_piece: 25 * 16_000, preroll: 8, trail: 8, dead_frames: 80, level_every: 2 }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum Out {
    Level(f32),
    /// A dead signal for `dead_frames` frames; raised once until sound returns.
    Silent,
    /// A finished piece of audio.
    Piece(Vec<f32>),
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
        }
    }

    /// Feeds samples (any length); returns what the whole frames in them produced, in order.
    pub fn push(&mut self, samples: &[f32]) -> Vec<Out> {
        self.carry.extend_from_slice(samples);
        let whole = self.carry.len() / FRAME * FRAME;
        let frames: Vec<f32> = self.carry.drain(..whole).collect();
        let mut out = Vec::new();
        for frame in frames.as_chunks::<FRAME>().0 {
            self.frame(frame, &mut out);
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
    fn frame(&mut self, frame: &[f32], out: &mut Vec<Out>) {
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
        let loud = rms > (floor * self.cfg.ratio).max(self.cfg.abs_min);
        // Down fast, up slowly; slower still while it is loud, so speech does not lift it but a noisy room does.
        let rate = if rms < floor { 0.5 } else if loud { 0.0002 } else { 0.05 };
        self.floor = Some((floor + (rms - floor) * rate).min(FLOOR_MAX));
        if self.open {
            self.buf.extend_from_slice(frame);
            if loud {
                self.speech += 1;
                self.quiet = 0;
            } else {
                self.quiet += 1;
            }
            if self.quiet >= self.cfg.hangover || self.buf.len() >= self.cfg.max_piece {
                let forced = self.quiet < self.cfg.hangover;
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

    fn close(&mut self) -> Option<Vec<f32>> {
        let mut buf = std::mem::take(&mut self.buf);
        let kept = self.speech >= self.cfg.min_speech;
        if self.quiet > self.cfg.trail {
            buf.truncate(buf.len() - (self.quiet - self.cfg.trail) * FRAME);
        }
        (self.open, self.speech, self.quiet) = (false, 0, 0);
        self.ring.clear();
        kept.then_some(buf)
    }
}
