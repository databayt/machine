//! What the person's own keys and mouse mean while Kun works: Esc twice is Stop, any other key or click means "I have
//! it", and the talk key (fn on a Mac) held alone is a request. Pure: events and the clock go in, signals come out. The numbers follow
//! freefall's `Safety.swift`.
//!
//! The listener gives only these few kinds. Which letter was pressed never gets here.

use std::time::Duration;

/// Two presses of Esc this close are Stop.
const TWICE: Duration = Duration::from_secs(1);
/// How long the talk key must be down alone. Shorter, and fn with an arrow, or a tap that changes the keyboard's
/// language, would start a request.
const HOLD: Duration = Duration::from_millis(250);
/// A nudge is fewer moves than this, or a shorter way, in [`MOVE_WINDOW`].
const MOVES: u32 = 3;
const MOVE_DISTANCE: f64 = 24.0;
const MOVE_WINDOW: Duration = Duration::from_millis(250);

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Input {
    Esc { repeat: bool },
    /// The talk key itself, going down or up.
    Talk { down: bool },
    /// Any other key going down, a modifier too.
    Key { modifier: bool },
    Click,
    Scroll,
    /// The pointer moved this far (points).
    Move(f64),
    /// The system took the listener away.
    Lost,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Signal {
    Stop,
    /// The person typed, clicked or scrolled: Kun waits.
    Took,
    /// The person moved the pointer on purpose. It matters only while Kun uses the real pointer.
    Moved,
    TalkStart,
    TalkEnd,
    /// The talk key turned out to be part of a shortcut.
    TalkCancel,
    /// Without a listener nobody can stop Kun, so it may not go on.
    Lost,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
enum Talk {
    #[default]
    Up,
    /// Down since then, not a request yet.
    Waiting(Duration),
    On,
    /// Down, but with other keys: nothing until it is up.
    Spoilt,
}

/// Times are since any fixed moment.
#[derive(Debug, Default)]
pub(super) struct Takeover {
    esc: Option<Duration>,
    talk: Talk,
    moves: Option<(Duration, u32, f64)>,
}

impl Takeover {
    pub(super) fn see(&mut self, input: Input, now: Duration) -> Option<Signal> {
        match input {
            // A held key repeats: that is one press.
            Input::Esc { repeat: true } => None,
            Input::Esc { repeat: false } => {
                let spoilt = self.spoil();
                if self.esc.take().is_some_and(|last| now.saturating_sub(last) <= TWICE) {
                    return Some(Signal::Stop);
                }
                self.esc = Some(now);
                Some(spoilt.unwrap_or(Signal::Took))
            }
            Input::Talk { down: true } => {
                if self.talk == Talk::Up {
                    self.talk = Talk::Waiting(now);
                }
                None
            }
            Input::Talk { down: false } => (std::mem::take(&mut self.talk) == Talk::On).then_some(Signal::TalkEnd),
            Input::Key { modifier } => {
                self.esc = None;
                self.spoil().or((!modifier).then_some(Signal::Took))
            }
            Input::Click | Input::Scroll => {
                self.esc = None;
                // Scrolling or clicking while talking is fine: the hand that does not hold the key is free.
                if self.talk == Talk::On { None } else { self.spoil().or(Some(Signal::Took)) }
            }
            Input::Move(far) => {
                let (since, n, way) = self.moves.filter(|(since, ..)| now.saturating_sub(*since) <= MOVE_WINDOW).unwrap_or((now, 0, 0.0));
                let (n, way) = (n + 1, way + far);
                let meant = n >= MOVES && way >= MOVE_DISTANCE;
                self.moves = (!meant).then_some((since, n, way));
                meant.then_some(Signal::Moved)
            }
            Input::Lost => {
                *self = Self::default();
                Some(Signal::Lost)
            }
        }
    }

    /// Call it often: the talk key starts a request by time alone.
    pub(super) fn tick(&mut self, now: Duration) -> Option<Signal> {
        let Talk::Waiting(since) = self.talk else { return None };
        if now.saturating_sub(since) < HOLD {
            return None;
        }
        self.talk = Talk::On;
        Some(Signal::TalkStart)
    }

    /// When the talk key has been down long enough, if it is waiting.
    #[cfg_attr(not(feature = "voice"), allow(dead_code, reason = "used by the talk key, which needs voice"))]
    pub(super) fn due(&self) -> Option<Duration> {
        if let Talk::Waiting(since) = self.talk { Some(since + HOLD) } else { None }
    }

    fn spoil(&mut self) -> Option<Signal> {
        match self.talk {
            Talk::Up | Talk::Spoilt => None,
            Talk::Waiting(_) => {
                self.talk = Talk::Spoilt;
                None
            }
            Talk::On => {
                self.talk = Talk::Spoilt;
                Some(Signal::TalkCancel)
            }
        }
    }
}

#[cfg(test)]
#[path = "takeover_test.rs"]
mod tests;
