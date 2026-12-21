//! The engine between a conversation and the devices. Every 5 ms it keeps the speaker a little ahead, gives the canceller
//! what was played and what was heard, and passes the clean microphone on. A device that goes away, changes or falls
//! silent for a second is opened again; until then the conversation gets silence, so it says it cannot hear.

use std::{
    sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel},
    time::{Duration, Instant},
};

use super::{
    Heard, Sound, Tell,
    clean::Clean,
    play::Player,
    wire::{Ports, Room},
};
use crate::voice::{audio::WHISPER_HZ, converse::io::Speech};

const TICK: Duration = Duration::from_millis(5);
/// The conversation gets the microphone in pieces of 50 ms: two of the detectors' frames.
const BATCH: usize = WHISPER_HZ as usize / 20;
/// How far ahead of the speaker the queue is kept: a late tick (Windows wakes a thread every 16 ms) is not heard.
const AHEAD_MS: u32 = 60;
const LOOK_EVERY: Duration = Duration::from_secs(1);
const RETRY: Duration = Duration::from_millis(500);
/// A microphone that gives nothing for this long is opened again, and one that gave only zeros since it was opened too:
/// that is how one the person had not allowed yet begins.
const LOST: Duration = Duration::from_secs(1);
const ZEROS: Duration = Duration::from_secs(2);
const GAP: Duration = Duration::from_millis(250);
const LEVEL_EVERY: Duration = Duration::from_millis(50);
/// The most the devices may take to open before the page has the sound instead.
const OPEN_WAIT: Duration = Duration::from_secs(4);

enum Order {
    Play(Speech),
    Stop,
    Mute(bool),
}

struct Native(Sender<Order>);

impl Sound for Native {
    fn play(&mut self, speech: Speech) {
        let _ = self.0.send(Order::Play(speech));
    }
    fn stop(&mut self) {
        let _ = self.0.send(Order::Stop);
    }
    fn mute(&mut self, on: bool) {
        let _ = self.0.send(Order::Mute(on));
    }
}

/// Opens `room` on a thread of its own, which runs until the [`Sound`] is dropped.
pub(super) fn open(mut room: Box<dyn Room>, tell: Tell) -> Result<Box<dyn Sound>, String> {
    let (tx, rx) = channel();
    let (up, opened) = channel();
    let work = move || {
        let link = match room.open().and_then(Link::new) {
            Ok(link) => link,
            Err(e) => return drop(up.send(Err(e))),
        };
        // Nobody waits any more: the page has the sound.
        if up.send(Ok(())).is_ok() {
            Engine::new(room, link, tell).run(&rx);
        }
    };
    std::thread::Builder::new().name("kun-sound".into()).spawn(work).map_err(|e| e.to_string())?;
    opened.recv_timeout(OPEN_WAIT).map_err(|_| "the sound devices did not open in time".to_owned())??;
    Ok(Box::new(Native(tx)))
}

/// Open devices and their canceller.
struct Link {
    ports: Ports,
    clean: Clean,
    since: Instant,
    /// The microphone gave something other than zero.
    alive: bool,
}

impl Link {
    fn new(ports: Ports) -> Result<Self, String> {
        let clean = Clean::new(ports.mic_rate, ports.out_rate)?;
        Ok(Self { ports, clean, since: Instant::now(), alive: false })
    }
}

struct Engine {
    room: Box<dyn Room>,
    link: Option<Link>,
    tell: Tell,
    player: Player,
    batch: Vec<f32>,
    muted: bool,
    playing: bool,
    /// The moment up to which the conversation has the microphone, and the last time the microphone gave anything.
    fed: Instant,
    heard: Instant,
    looked: Instant,
    level: (f32, u32, Instant),
}

impl Engine {
    fn new(room: Box<dyn Room>, link: Link, tell: Tell) -> Self {
        let now = Instant::now();
        Self { room, link: Some(link), tell, player: Player::default(), batch: Vec::new(), muted: false, playing: false, fed: now, heard: now, looked: now, level: (0.0, 0, now) }
    }

    fn run(mut self, rx: &Receiver<Order>) {
        loop {
            match rx.recv_timeout(TICK) {
                Ok(order) => self.order(order),
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return,
            }
            self.tick(Instant::now());
        }
    }

    fn order(&mut self, order: Order) {
        match order {
            Order::Play(speech) => self.player.push(speech),
            Order::Stop => {
                self.player.clear();
                if let Some(l) = self.link.as_ref().filter(|l| l.ports.queued() > 0) {
                    l.ports.wire.cut();
                }
            }
            Order::Mute(on) => {
                self.muted = on;
                self.batch.clear();
                (self.fed, self.heard) = (Instant::now(), Instant::now());
                if let Some(l) = &self.link {
                    l.ports.keep.mic(!on);
                }
            }
        }
    }

    fn tick(&mut self, now: Instant) {
        self.mend(now);
        self.listen(now);
        self.talk(now);
    }

    /// Opens the devices again when they are gone or are not the system's any more.
    fn mend(&mut self, now: Instant) {
        let wait = if self.link.is_some() { LOOK_EVERY } else { RETRY };
        let due = now.saturating_duration_since(self.looked) >= wait;
        let gone = self.link.as_ref().is_some_and(|l| {
            let lost = !self.muted && now.saturating_duration_since(self.heard) >= LOST;
            let zeros = !self.muted && !self.playing && !l.alive && now.saturating_duration_since(l.since) >= ZEROS;
            l.ports.wire.broken() || lost || zeros
        });
        if !due && !gone {
            return;
        }
        self.looked = now;
        if self.link.is_some() && !gone && !self.room.changed() {
            return;
        }
        // The old devices close first: a headset cannot be opened twice.
        self.link = None;
        let began = Instant::now();
        match self.room.open().and_then(Link::new) {
            Ok(mut link) => {
                link.ports.keep.mic(!self.muted);
                // A headset takes a second or more to open: that is not a second without sound.
                self.heard = now + began.elapsed();
                link.since = self.heard;
                self.link = Some(link);
            }
            Err(e) => tracing::debug!("voice sound: {e}"),
        }
    }

    fn listen(&mut self, now: Instant) {
        let Some(l) = self.link.as_mut() else { return self.silence(now) };
        let level = &mut self.level;
        let far = std::iter::from_fn(|| l.ports.played.pop().ok()).inspect(|s| {
            level.0 += s * s;
            level.1 += 1;
        });
        if self.muted {
            far.for_each(drop);
            while l.ports.mic.pop().is_ok() {}
            (self.fed, self.heard) = (now, now);
            return;
        }
        l.clean.far(far);
        let (mut any, mut alive) = (false, false);
        l.clean.near(std::iter::from_fn(|| l.ports.mic.pop().ok()).inspect(|s| (any, alive) = (true, alive || *s != 0.0)));
        l.alive |= alive;
        if any {
            (self.fed, self.heard) = (now, now);
        }
        l.clean.run(&mut self.batch);
        self.silence(now);
        while self.batch.len() >= BATCH {
            let rest = self.batch.split_off(BATCH);
            (self.tell)(Heard::Mic(std::mem::replace(&mut self.batch, rest)));
        }
    }

    /// Fills in for a microphone that gives nothing.
    #[allow(clippy::cast_possible_truncation)] // a gap is under a few seconds
    fn silence(&mut self, now: Instant) {
        let gap = now.saturating_duration_since(self.fed);
        if self.muted || gap < GAP {
            return;
        }
        self.fed = now;
        self.batch.clear();
        (self.tell)(Heard::Mic(vec![0.0; gap.as_millis() as usize * WHISPER_HZ as usize / 1_000]));
    }

    #[allow(clippy::cast_precision_loss)] // a level is some thousand samples
    fn talk(&mut self, now: Instant) {
        let mut playing = !self.player.is_empty();
        if let Some(l) = self.link.as_mut() {
            let ahead = (l.ports.out_rate * AHEAD_MS / 1_000) as usize;
            let ahead = ahead.max(2 * l.ports.wire.block()).min(l.ports.out.buffer().capacity());
            let cutting = l.ports.wire.cutting();
            while !cutting && l.ports.queued() < ahead {
                let Some(s) = self.player.pull(l.ports.out_rate) else { break };
                let _ = l.ports.out.push(s);
            }
            playing |= !cutting && l.ports.queued() > 0;
        }
        if playing != self.playing {
            self.playing = playing;
            (self.tell)(Heard::Playing(playing));
        }
        if now.saturating_duration_since(self.level.2) >= LEVEL_EVERY {
            let (sum, n, _) = std::mem::replace(&mut self.level, (0.0, 0, now));
            if playing && n > 0 {
                (self.tell)(Heard::Level(((sum / n as f32).sqrt() * 3.0).min(1.0)));
            }
        }
    }
}

#[cfg(test)]
#[path = "sound_test.rs"]
mod tests;
