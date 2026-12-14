//! The stage clock of one live-conversation turn. Pure: no I/O, no globals, and no `Instant::now()` inside. The actor
//! passes every time in, and the marks come out as the `StageMs` of the turn log (`turnlog.rs`). Every number is
//! milliseconds after the moment the person stopped talking.

use std::{
    collections::VecDeque,
    time::{Duration, Instant},
};

use super::super::{
    turnlog::{StageMs, TurnMode, TurnRow},
    types::ReplySource,
};

/// The stages of one turn, in the order they normally happen (the two interrupt stages only on a barge-in).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Stage {
    /// The pause was long enough: the voice-activity detector closed the piece.
    Endpoint,
    /// The words of the piece came back from the speech model.
    Transcript,
    /// The brain's first token.
    FirstToken,
    /// The first whole sentence of the reply.
    FirstSentence,
    /// The first sentence was turned into audio.
    AudioReady,
    /// The page was told to play the first audio.
    FirstAudio,
    /// The last reply audio finished.
    AudioEnd,
    /// The person spoke over the reply.
    Interrupt,
    /// The reply went quiet after the interruption.
    InterruptStop,
}

const STAGES: usize = 9;

/// The clock of one turn: the moment speech ended, whether the piece was forced, and one mark per stage.
#[derive(Debug, Clone)]
pub struct TurnClock {
    speech_end: Instant,
    forced: bool,
    marks: [Option<u32>; STAGES],
}

impl TurnClock {
    /// Starts the clock at `speech_end`, the last loud frame. `forced`: the piece was cut at the length limit or
    /// flushed by stop, so there was no pause to subtract.
    #[must_use]
    pub fn start(speech_end: Instant, forced: bool) -> Self {
        Self { speech_end, forced, marks: [None; STAGES] }
    }

    /// Records `stage` at `at`, as milliseconds after speech end. The first mark of a stage wins; a time before speech
    /// end records 0.
    pub fn mark(&mut self, stage: Stage, at: Instant) {
        let ms = u32::try_from(at.saturating_duration_since(self.speech_end).as_millis()).unwrap_or(u32::MAX);
        let slot = &mut self.marks[stage as usize];
        if slot.is_none() {
            *slot = Some(ms);
        }
    }

    /// The milliseconds `stage` was marked at, or `None` when it never happened.
    #[must_use]
    pub fn get(&self, stage: Stage) -> Option<u32> {
        self.marks[stage as usize]
    }

    /// Whether the piece was cut at the limit or flushed, so `Endpoint` holds no pause.
    #[must_use]
    pub fn forced(&self) -> bool {
        self.forced
    }

    /// The marks as the turn log's `StageMs` (`cleaned` belongs to dictation and stays empty).
    #[must_use]
    // The `..` keeps this compiling when dictation adds fields of its own to `StageMs` (turnlog.rs).
    #[allow(clippy::needless_update)]
    pub fn ms(&self) -> StageMs {
        StageMs {
            endpoint: self.get(Stage::Endpoint),
            transcript: self.get(Stage::Transcript),
            cleaned: None,
            first_token: self.get(Stage::FirstToken),
            first_sentence: self.get(Stage::FirstSentence),
            audio_ready: self.get(Stage::AudioReady),
            first_audio: self.get(Stage::FirstAudio),
            audio_end: self.get(Stage::AudioEnd),
            interrupt: self.get(Stage::Interrupt),
            interrupt_stop: self.get(Stage::InterruptStop),
            ..StageMs::default()
        }
    }
}

/// The moment speech ended, given when the voice-activity detector closed the piece: `closed - hangover`, or `closed`
/// itself when `forced` (no pause was waited out).
#[must_use]
pub fn speech_end(closed: Instant, hangover: Duration, forced: bool) -> Instant {
    if forced { closed } else { closed.checked_sub(hangover).unwrap_or(closed) }
}

/// The most closed pieces kept while waiting for their words.
const MAX_PENDING: usize = 32;

/// The turn in progress: its clock and what the page and the reply have done so far.
#[path = "converse_kun.rs"]
mod kun;

#[derive(Debug)]
struct Open {
    clock: TurnClock,
    lang: String,
    /// Set when the reply is fully written and voiced.
    source: Option<ReplySource>,
    cut: bool,
    playing: bool,
    got_audio: bool,
    quiet: Option<Instant>,
    /// When the spoken acknowledgement (`converse_ack.rs`) ends: it is audio, but not the reply's.
    acked: Option<Instant>,
    /// The code of why the brain failed (`talk_why.rs`), a word and never what was said.
    why: Option<&'static str>,
    kun: kun::Mark,
}

/// Owns the lifecycle of the turns of one conversation and returns each finished turn's row. Pure: every time is passed in.
#[derive(Debug)]
pub struct Tracker {
    hangover: Duration,
    onset: Duration,
    max_piece: usize,
    model: Option<String>,
    pieces: u32,
    closed: VecDeque<(u32, Instant, bool)>,
    open: Option<Open>,
}

impl Tracker {
    /// `hangover`: the pause the detector waits out. `onset`: the speech it needs before it reports speech (a voice
    /// barge-in began this long before it was seen). `max_piece`: samples at which a piece is cut. `model`: the speech
    /// model's id for the row.
    #[must_use]
    pub fn new(hangover: Duration, onset: Duration, max_piece: usize, model: Option<String>) -> Self {
        Self { hangover, onset, max_piece, model, pieces: 0, closed: VecDeque::new(), open: None }
    }

    /// The detector closed a piece of `samples` samples at `at`. Numbered 0, 1, 2, ...; forced when `samples >=
    /// max_piece`. At most 32 stay pending.
    pub fn piece_closed(&mut self, at: Instant, samples: usize) {
        self.closed.push_back((self.pieces, at, samples >= self.max_piece));
        self.pieces += 1;
        while self.closed.len() > MAX_PENDING {
            self.closed.pop_front();
        }
    }

    /// A turn starts: the words of piece `piece` are ready at `at`. Returns the row of the turn before, if it was still
    /// open. A piece not found (or `None`) starts the clock at `at`, forced.
    pub fn turn(&mut self, piece: Option<u32>, at: Instant, lang: &str) -> Option<TurnRow> {
        let prev = self.finish();
        let mut found = None;
        if let Some(p) = piece {
            while self.closed.front().is_some_and(|c| c.0 < p) {
                self.closed.pop_front();
            }
            if self.closed.front().is_some_and(|c| c.0 == p) {
                found = self.closed.pop_front();
            }
        }
        let mut clock = match found {
            Some((_, closed, forced)) => {
                let mut c = TurnClock::start(speech_end(closed, self.hangover, forced), forced);
                c.mark(Stage::Endpoint, closed);
                c
            }
            None => TurnClock::start(at, true),
        };
        clock.mark(Stage::Transcript, at);
        let open = Open { clock, lang: lang.to_owned(), source: None, cut: false, playing: false, got_audio: false, quiet: None, acked: None, why: None, kun: kun::Mark::default() };
        self.open = Some(open);
        prev
    }

    /// The brain failed for `code`: the turn's row keeps it (the first one wins).
    pub fn fail(&mut self, code: &'static str) {
        if let Some(o) = self.open.as_mut() {
            o.why.get_or_insert(code);
        }
    }

    /// `FirstToken` / `FirstSentence` (first mark wins; nothing with no open turn).
    pub fn mark(&mut self, stage: Stage, at: Instant) {
        if let Some(o) = self.open.as_mut() {
            o.clock.mark(stage, at);
        }
    }

    /// Reply audio was handed to the page: marks `AudioReady` and forgets an earlier "went quiet".
    pub fn audio(&mut self, at: Instant) {
        if let Some(o) = self.open.as_mut() {
            o.clock.mark(Stage::AudioReady, at);
            // The page is still playing the acknowledgement and goes on without a pause: the reply is heard when it ends.
            if let (false, true, Some(end)) = (o.got_audio, o.playing, o.acked) {
                o.clock.mark(Stage::FirstAudio, end.max(at));
            }
            (o.got_audio, o.quiet) = (true, None);
        }
    }

    /// An acknowledgement was handed to the page; it will be heard until `ends`. It is not the reply's first audio.
    pub fn ack(&mut self, ends: Instant) {
        if let Some(o) = self.open.as_mut() {
            o.acked = Some(ends);
        }
    }

    /// The page says its audio started (`on`) or stopped. On: marks `FirstAudio`. Off: a cut turn marks `InterruptStop`
    /// and is returned; otherwise the quiet time is remembered, and the row returned if the reply is already done.
    pub fn playing(&mut self, on: bool, at: Instant) -> Option<TurnRow> {
        let o = self.open.as_mut()?;
        o.playing = on;
        if on {
            // Only the acknowledgement is playing: `FirstAudio` waits for the reply's own first sentence.
            if o.acked.is_none() || o.got_audio {
                o.clock.mark(Stage::FirstAudio, at);
            }
            o.quiet = None;
            return None;
        }
        if o.cut {
            o.clock.mark(Stage::InterruptStop, at);
            return self.finish();
        }
        if o.got_audio {
            o.quiet = Some(at);
        }
        if o.source.is_some() { self.finish() } else { None }
    }

    /// The reply was cut at `at`, by the person's voice (`by_voice`: `Interrupt` is back-dated by the onset) or by a tap
    /// or a new turn. Nothing audible: the row now; else it waits for `playing(false)`.
    pub fn interrupted(&mut self, at: Instant, by_voice: bool) -> Option<TurnRow> {
        let o = self.open.as_mut()?;
        if o.cut {
            return None;
        }
        o.cut = true;
        let from = if by_voice { at.checked_sub(self.onset).unwrap_or(at) } else { at };
        o.clock.mark(Stage::Interrupt, from);
        if o.playing { None } else { self.finish() }
    }

    /// The reply is fully written and voiced. Returns the row now when the page is not playing and either went quiet
    /// after the last audio or never got audio; else waits for `playing(false)`.
    pub fn reply_done(&mut self, source: ReplySource) -> Option<TurnRow> {
        let o = self.open.as_mut()?;
        o.source = Some(source);
        if !o.cut && !o.playing && (o.quiet.is_some() || !o.got_audio) { self.finish() } else { None }
    }

    /// Ends whatever is open (stop, cancel, closed).
    pub fn flush(&mut self) -> Option<TurnRow> {
        self.finish()
    }

    fn finish(&mut self) -> Option<TurnRow> {
        let mut o = self.open.take()?;
        if let (false, Some(q)) = (o.cut, o.quiet) {
            o.clock.mark(Stage::AudioEnd, q);
        }
        let source = o.source.map(|s| match s {
            ReplySource::Haiku => "haiku",
            ReplySource::Local => "local",
            ReplySource::None => "none",
        });
        Some(TurnRow {
            at: String::new(),
            mode: TurnMode::Converse,
            lang: Some(o.lang),
            model: self.model.clone(),
            source: source.map(str::to_owned),
            gate: None,
            forced: o.clock.forced(),
            audio_ms: None,
            why: o.why.map(str::to_owned),
            kun: o.kun.timing,
            early: o.kun.early,
            v: None,
            ms: o.clock.ms(),
        })
    }
}

#[cfg(test)]
#[path = "converse_clock_test.rs"]
mod tests;
