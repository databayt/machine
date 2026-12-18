//! A live transcript of the room: one listening session per speaker, each named, their finished sentences kept in order.
//!
//! The page taps every voice it can hear (its own microphone and each remote track) and feeds them here, one participant
//! per `track`. A session per track decodes on this computer with the dictation model and lists the language each person
//! speaks. Only the local microphone has echo cancellation: speech from a loudspeaker is not expected to come back through
//! it (the browser removes what it plays from what it records), and a remote track is the far end's own clean signal; if lines
//! turn up twice in a real call, that is a finding to report. Words are never logged.

use std::{
    collections::{HashMap, HashSet},
    sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError, atomic::AtomicU32},
    time::{Duration, Instant},
};

use super::{
    MeetError,
    transcript_event::{Heard, heard},
    transcript_md::line_bytes,
    transcript_tap::Tap,
    transcript_types::{Line, StopWhy, TranscriptEvent},
};
use crate::voice::session::{self, Listen, SessionConfig, SessionHandle, Sink, Transcriber};

/// Where events go (the page's `Channel`, or a collector in tests).
pub(super) type Emit = Arc<dyn Fn(TranscriptEvent) + Send + Sync>;

/// A transcript follows at most this many voices at once.
pub(super) const MAX_TRACKS: usize = 12;
/// A transcript runs at most two hours.
pub(super) const MAX_MS: u32 = 2 * 60 * 60 * 1000;
/// The lines may fill half a note: the other half is what the note already holds.
pub(super) const MAX_BYTES: usize = crate::notes::store::MAX_BODY / 2;
/// A transcript nobody has fed for this long no longer counts as running (its page is gone).
pub(super) const IDLE: Duration = Duration::from_mins(1);

/// What bounds a transcript.
#[derive(Debug, Clone, Copy)]
pub(super) struct Limits {
    pub tracks: usize,
    pub ms: u32,
    pub bytes: usize,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            tracks: MAX_TRACKS,
            ms: MAX_MS,
            bytes: MAX_BYTES,
        }
    }
}

/// What a transcript is made of.
pub(super) struct Setup {
    pub transcriber: Arc<dyn Transcriber>,
    pub hot_prompt: String,
    /// The language a line gets when whisper names none (the page's).
    pub fallback_lang: String,
    pub limits: Limits,
    pub emit: Emit,
    /// How long the last piece of a stopped speaker may take before its last words are given up.
    pub safety: Duration,
    /// How long `stop` waits for every speaker's last piece.
    pub wait: Duration,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

#[derive(Default)]
struct Inner {
    lines: Vec<Line>,
    bytes: usize,
    stopped: Option<StopWhy>,
    /// After `stop` or `cancel`: nothing more is taken.
    done: bool,
    /// Sessions that said `Closed`.
    closed: u32,
}

#[derive(Default)]
struct Shared {
    inner: Mutex<Inner>,
    cv: Condvar,
}

#[derive(Default)]
struct Tracks {
    live: HashMap<String, SessionHandle>,
    refused: HashSet<String>,
    /// Sessions ever opened (the next one's id).
    made: u32,
}

pub(super) struct Transcript {
    start: Instant,
    setup: Setup,
    shared: Arc<Shared>,
    tracks: Mutex<Tracks>,
    last_feed: Mutex<Instant>,
}

impl Transcript {
    /// A transcript that began at `start`.
    #[must_use]
    pub(super) fn new(setup: Setup, start: Instant) -> Self {
        Self {
            start,
            setup,
            shared: Arc::new(Shared::default()),
            tracks: Mutex::new(Tracks::default()),
            last_feed: Mutex::new(Instant::now()),
        }
    }

    /// Whether it still takes audio: not stopped, not ended by a limit, and fed lately.
    #[must_use]
    pub(super) fn running(&self) -> bool {
        let g = lock(&self.shared.inner);
        !g.done && g.stopped.is_none() && lock(&self.last_feed).elapsed() < IDLE
    }

    /// Audio (16 kHz mono) of the speaker `track`, named `name`. The first chunk of a track opens its session.
    ///
    /// # Errors
    /// [`MeetError::TooMany`] for a voice past the limit (told to the page once).
    pub(super) fn feed(&self, track: &str, name: &str, pcm: Vec<f32>) -> Result<(), MeetError> {
        *lock(&self.last_feed) = Instant::now();
        if u128::from(self.setup.limits.ms) < self.start.elapsed().as_millis() {
            self.limit(StopWhy::Time);
        }
        if lock(&self.shared.inner).stopped.is_some() {
            return Ok(());
        }
        let mut tracks = lock(&self.tracks);
        if let Some(h) = tracks.live.get(track) {
            h.feed(pcm);
            return Ok(());
        }
        if tracks.refused.contains(track) {
            return Ok(());
        }
        if tracks.live.len() >= self.setup.limits.tracks {
            tracks.refused.insert(track.to_owned());
            (self.setup.emit)(TranscriptEvent::Skipped {
                track: track.to_owned(),
                name: name.to_owned(),
            });
            return Err(MeetError::TooMany);
        }
        tracks.made += 1;
        let handle = self.open(tracks.made, track, name);
        handle.feed(pcm);
        tracks.live.insert(track.to_owned(), handle);
        Ok(())
    }

    /// A speaker left: their last piece is decoded and their place is free again.
    pub(super) fn end_track(&self, track: &str) {
        let handle = lock(&self.tracks).live.remove(track);
        if let Some(h) = handle {
            h.stop();
        }
    }

    /// Ends the transcript by itself: tells the page once.
    fn limit(&self, why: StopWhy) {
        let mut g = lock(&self.shared.inner);
        if g.stopped.is_none() && !g.done {
            g.stopped = Some(why);
            (self.setup.emit)(TranscriptEvent::Stopped { why });
        }
    }

    fn open(&self, id: u32, track: &str, name: &str) -> SessionHandle {
        let tap = Arc::new(Tap::new(Arc::clone(&self.setup.transcriber)));
        let mut cfg = SessionConfig::new(
            id,
            Arc::new(AtomicU32::new(id)),
            None,
            self.setup.hot_prompt.clone(),
        );
        cfg.interims = false;
        cfg.listen = Some(Listen::default());
        cfg.safety = self.setup.safety;
        session::spawn(
            cfg,
            Arc::clone(&tap) as Arc<dyn Transcriber>,
            self.sink(track, name, tap),
        )
    }

    fn sink(&self, track: &str, name: &str, tap: Arc<Tap>) -> Sink {
        let (shared, emit, start) = (
            Arc::clone(&self.shared),
            Arc::clone(&self.setup.emit),
            self.start,
        );
        let (max, fallback) = (self.setup.limits.bytes, self.setup.fallback_lang.clone());
        let (track, name) = (track.to_owned(), name.to_owned());
        Arc::new(move |ev| match heard(&ev) {
            Heard::Final(text) => {
                let began = tap.began().unwrap_or_else(Instant::now);
                let at_ms = u32::try_from(began.saturating_duration_since(start).as_millis()).unwrap_or(u32::MAX);
                let lang = tap.last().unwrap_or_else(|| fallback.clone());
                shared.push(
                    Line {
                        name: name.clone(),
                        track: track.clone(),
                        text,
                        lang,
                        at_ms,
                    },
                    &emit,
                    max,
                );
            }
            Heard::Error(msg) => emit(TranscriptEvent::Error { msg }),
            Heard::Closed => {
                lock(&shared.inner).closed += 1;
                shared.cv.notify_all();
            }
            Heard::Other => {}
        })
    }

    /// Stops every speaker, waits (a little) for their last pieces and returns all the lines, in time order.
    #[must_use]
    pub(super) fn stop(&self) -> Vec<Line> {
        let (handles, made) = {
            let mut t = lock(&self.tracks);
            (t.live.drain().map(|(_, h)| h).collect::<Vec<_>>(), t.made)
        };
        for h in &handles {
            h.stop();
        }
        let deadline = Instant::now() + self.setup.wait;
        let mut g = lock(&self.shared.inner);
        while g.closed < made {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                break;
            }
            g = self
                .shared
                .cv
                .wait_timeout(g, left)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
        g.done = true;
        drop(g);
        for h in &handles {
            h.cancel();
        }
        let mut lines = lock(&self.shared.inner).lines.clone();
        lines.sort_by_key(|l| l.at_ms);
        lines
    }

    /// Drops everything: no more lines, nothing returned.
    pub(super) fn cancel(&self) {
        let handles: Vec<_> = lock(&self.tracks).live.drain().map(|(_, h)| h).collect();
        lock(&self.shared.inner).done = true;
        for h in handles {
            h.cancel();
        }
    }
}

impl Shared {
    /// Keeps a line and tells the page, in the same order: both under one lock. The line that would pass `max` ends the
    /// transcript instead.
    fn push(&self, line: Line, emit: &Emit, max: usize) {
        let mut g = lock(&self.inner);
        if g.done || g.stopped.is_some() {
            return;
        }
        let n = line_bytes(&line);
        if g.bytes + n > max {
            g.stopped = Some(StopWhy::Size);
            emit(TranscriptEvent::Stopped { why: StopWhy::Size });
            return;
        }
        g.bytes += n;
        g.lines.push(line.clone());
        emit(TranscriptEvent::Line { line });
    }
}

#[cfg(test)]
#[path = "transcript_test.rs"]
mod tests;
