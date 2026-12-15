//! What the person is looking at, as a live turn tells kun (machine#223): the screen's name, the local time, and the last
//! messages of the chat on screen. `screen` and `time` always go; `chat` only while `validation::chat_may_go` says so,
//! and the rule runs on every push. Nothing here is ever logged: not the chat, not the screen, not the time.
//! Pure parts are tested in `converse_screen_test.rs`.

use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};

use super::super::{types::ChatTurn, validation::chat_may_go};
use crate::pack::DataClass;

/// The most messages of the chat a turn carries.
pub const CHAT_MAX: usize = 6;
/// The longest text of one of them, in characters (it is often Arabic: not bytes).
pub const CHAT_TEXT_MAX: usize = 600;
/// The farthest a UTC offset may be, in minutes (UTC+14).
const OFFSET_MAX: i32 = 14 * 60;

/// Whether `name` fits kun's pattern for a screen: `^[A-Za-z0-9._/-]{1,64}$`.
#[must_use]
pub fn screen_ok(name: &str) -> bool {
    (1..=64).contains(&name.len()) && name.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'/' | b'-'))
}

/// The chat as a turn may carry it: only `user` and `assistant`, no blank text, the last [`CHAT_MAX`], each text cut to
/// [`CHAT_TEXT_MAX`] characters. Whatever the page sent.
#[must_use]
pub fn cap_chat(chat: Vec<ChatTurn>) -> Vec<ChatTurn> {
    let mut kept: Vec<ChatTurn> = chat.into_iter().filter(|t| (t.role == "user" || t.role == "assistant") && !t.text.trim().is_empty()).collect();
    kept.drain(..kept.len().saturating_sub(CHAT_MAX));
    for t in &mut kept {
        if let Some((at, _)) = t.text.char_indices().nth(CHAT_TEXT_MAX) {
            t.text.truncate(at);
        }
    }
    kept
}

/// The person's local time to the minute with its offset, `2026-12-14T16:45+02:00`, from Unix seconds and the offset in
/// minutes east of UTC. Plain arithmetic: no date crate. `None` when the offset is beyond +-14 hours.
#[must_use]
pub fn local_time(unix_secs: i64, offset_min: i32) -> Option<String> {
    if offset_min.abs() > OFFSET_MAX {
        return None;
    }
    let local = unix_secs + i64::from(offset_min) * 60;
    let (days, rest) = (local.div_euclid(86_400), local.rem_euclid(86_400));
    // Days since 1970-01-01 to a civil date (the proleptic Gregorian calendar, eras of 400 years).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    let sign = if offset_min < 0 { '-' } else { '+' };
    let off = offset_min.abs();
    Some(format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}{sign}{:02}:{:02}", rest / 3_600, rest % 3_600 / 60, off / 60, off % 60))
}

struct Inner {
    screen: Option<String>,
    offset_min: Option<i32>,
    /// The department's class, read once when the conversation started and kept for its life.
    class: Option<DataClass>,
    chat: Mutex<Vec<ChatTurn>>,
    /// The chat was private (or its privacy was not said) at some moment of this conversation.
    private: AtomicBool,
}

/// The screen, the clock's offset and the chat snapshot of one conversation. The command that pushes a new chat and the
/// actor that builds each request share it.
#[derive(Clone)]
pub struct Look(Arc<Inner>);

impl Default for Look {
    fn default() -> Self {
        Self::new(None, None, None)
    }
}

impl Look {
    /// A `screen` that does not fit the pattern is dropped, and so is an offset beyond +-14 hours.
    #[must_use]
    pub fn new(screen: Option<String>, offset_min: Option<i32>, class: Option<DataClass>) -> Self {
        let screen = screen.filter(|s| screen_ok(s));
        let offset_min = offset_min.filter(|o| o.abs() <= OFFSET_MAX);
        Self(Arc::new(Inner { screen, offset_min, class, chat: Mutex::new(Vec::new()), private: AtomicBool::new(false) }))
    }

    /// Replaces the snapshot with `chat` when [`chat_may_go`] says it may, else clears it at once. Called for the start's
    /// chat and for every push after it.
    pub fn push_chat(&self, chat: Vec<ChatTurn>, private_chat: Option<bool>) {
        if private_chat != Some(false) {
            self.0.private.store(true, Ordering::Release);
        }
        let next = if chat_may_go(self.0.class, private_chat) { cap_chat(chat) } else { Vec::new() };
        if let Ok(mut held) = self.0.chat.lock() {
            *held = next;
        }
    }

    /// Whether the chat was private at any moment so far: a recording of the conversation is then thrown away.
    #[must_use]
    pub fn went_private(&self) -> bool {
        self.0.private.load(Ordering::Acquire)
    }

    #[must_use]
    pub fn screen(&self) -> Option<String> {
        self.0.screen.clone()
    }

    /// The person's local time now, or `None` when the page gave no usable offset.
    #[must_use]
    pub fn time(&self) -> Option<String> {
        let secs = i64::try_from(SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs()).ok()?;
        local_time(secs, self.0.offset_min?)
    }

    #[must_use]
    pub fn chat(&self) -> Vec<ChatTurn> {
        self.0.chat.lock().map(|c| c.clone()).unwrap_or_default()
    }
}

#[cfg(test)]
#[path = "converse_screen_test.rs"]
mod tests;
