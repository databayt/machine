//! What the person actually heard of the latest reply (machine#231). The reply is written and voiced faster than it
//! plays, so when it is cut off the history would otherwise hold words nobody heard, and Kun would go on as if they had.

use std::time::Instant;

use super::super::types::ChatTurn;

/// The latest turn's audio: each clip's sentence (empty for an acknowledgement) and length, and how long it has played.
#[derive(Default)]
pub(super) struct Spoken {
    clips: Vec<(String, f64)>,
    played: f64,
    since: Option<Instant>,
    /// Said without the page being told the words (`converse_doing.rs`): only the echo check may read them.
    aside: String,
}

impl Spoken {
    pub(super) fn aside(words: String) -> Self {
        Self { aside: words, ..Self::default() }
    }

    /// A clip left for the page.
    pub(super) fn sent(&mut self, sentence: String, secs: f64) {
        self.clips.push((sentence, secs));
    }

    /// Everything Kun has said so far, as one text. For comparing on this computer; an aside is in it.
    pub(super) fn text(&self) -> String {
        self.clips.iter().map(|c| c.0.as_str()).chain([self.aside.as_str()]).filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" ")
    }

    /// How long the audio has been playing without a pause, in milliseconds.
    pub(super) fn playing_ms(&self, at: Instant) -> u32 {
        self.since.map_or(0, |s| u32::try_from(at.saturating_duration_since(s).as_millis()).unwrap_or(u32::MAX))
    }

    /// The page says its audio started or stopped.
    pub(super) fn playing(&mut self, on: bool, at: Instant) {
        if let Some(since) = self.since.take() {
            self.played += at.saturating_duration_since(since).as_secs_f64();
        }
        self.since = on.then_some(at);
    }

    /// The reply was cut at `at`: its line in `history` (the last one, when it is Kun's) keeps the sentences that had
    /// started playing, marked "…" when some did not, and goes when none had. A finished reply with no audio was read on
    /// screen, so it stays whole.
    /// `unsent`: some of it had not left for the page (still being written, voiced or held back), so was not heard.
    /// Returns what the line keeps (empty when it went), or `None` when it stays as it was.
    pub(super) fn cut(&self, at: Instant, unsent: bool, history: &mut Vec<ChatTurn>) -> Option<String> {
        if (self.clips.is_empty() && !unsent) || history.last().is_none_or(|t| t.role != "assistant") {
            return None;
        }
        let played = self.played + self.since.map_or(0.0, |s| at.saturating_duration_since(s).as_secs_f64());
        let (mut start, mut heard, mut missed) = (0.0, Vec::new(), unsent);
        for (sentence, secs) in &self.clips {
            if !sentence.is_empty() {
                if start < played {
                    heard.push(sentence.trim());
                } else {
                    missed = true;
                }
            }
            start += secs;
        }
        if !missed {
            return None;
        }
        let kept = if heard.is_empty() { String::new() } else { format!("{} …", heard.join(" ")) };
        if kept.is_empty() {
            history.pop();
        } else if let Some(line) = history.last_mut() {
            line.text.clone_from(&kept);
        }
        Some(kept)
    }
}

#[cfg(test)]
#[path = "converse_heard_test.rs"]
mod tests;
