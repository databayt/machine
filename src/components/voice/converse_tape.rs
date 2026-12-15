//! A recording of a live conversation, for the scorecard (`EVAL.md`, "Recording a live conversation"): what the
//! microphone gave Kun, and when Kun itself was speaking or was cut. Off unless the person put a `RECORD` file in the
//! folder, and never for private data: a chat that turns private while it runs throws the whole recording away.

use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};

use super::super::screen::Look;
use crate::{pack::DataClass, voice::eval};

/// The folder of live recordings inside the clip folder.
const LIVE: &str = "live";
/// The longest recording kept (20 minutes); what comes after is not recorded.
const MAX: usize = 20 * 60 * 16_000;

/// What sits beside the WAV. Positions are samples at 16 kHz.
#[derive(Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(in crate::voice) struct Marks {
    /// Where Kun's voice was audible: start and end.
    pub playing: Vec<(usize, usize)>,
    /// Where a sound cut the reply.
    pub cuts: Vec<usize>,
}

/// A recording in progress.
pub(super) struct Tape {
    dir: PathBuf,
    look: Look,
    pcm: Vec<f32>,
    marks: Marks,
    on: bool,
}

/// Where a conversation may be recorded, or `None`: the person asked (`RECORD`), the department's data is the company's
/// own, and the page said the chat is not private.
#[must_use]
pub(in crate::voice) fn wanted(clips: Option<PathBuf>, class: Option<DataClass>, private_chat: Option<bool>) -> Option<PathBuf> {
    let dir = clips?.join(LIVE);
    (eval::capture_wanted(&dir) && eval::capture_allowed(class, private_chat != Some(false))).then_some(dir)
}

impl Tape {
    pub(super) fn new(dir: PathBuf, look: Look) -> Self {
        Self { dir, look, pcm: Vec::new(), marks: Marks::default(), on: false }
    }

    /// Samples from the microphone, and whether Kun's voice was audible while they came.
    pub(super) fn push(&mut self, pcm: &[f32], playing: bool) {
        if self.look.went_private() || self.pcm.len() + pcm.len() > MAX {
            return;
        }
        let at = self.pcm.len();
        self.pcm.extend_from_slice(pcm);
        if playing && !self.on {
            self.marks.playing.push((at, at));
        }
        if playing && let Some(last) = self.marks.playing.last_mut() {
            last.1 = self.pcm.len();
        }
        self.on = playing;
    }

    /// A sound cut the reply now.
    pub(super) fn cut(&mut self) {
        self.marks.cuts.push(self.pcm.len());
    }

    fn save(&self) -> std::io::Result<()> {
        let secs = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let wav = self.dir.join(format!("live-{secs}.wav"));
        eval::write_wav(&wav, &self.pcm, 16_000)?;
        fs::write(wav.with_extension("json"), serde_json::to_string(&self.marks)?)
    }
}

/// The conversation is over, however it ended.
impl Drop for Tape {
    fn drop(&mut self) {
        if self.pcm.is_empty() || self.look.went_private() {
            return;
        }
        if let Err(e) = self.save() {
            tracing::warn!("voice recording: {e}");
        }
    }
}

/// What a conversation writes about its cuts: nothing by default, so tests leave no files behind.
#[derive(Debug, Clone, Default)]
pub struct Notes {
    /// The folder of `voice-cuts.jsonl`.
    pub(in crate::voice) cuts: Option<PathBuf>,
    /// The folder of the recording (`wanted`).
    pub(in crate::voice) tape: Option<PathBuf>,
    /// Where closed pieces go to learn and score the owner's voice (`ear_who.rs`); none in tests.
    pub(in crate::voice) who: Option<crate::voice::ear::who::Feed>,
}

impl Notes {
    /// Only the cuts, into `dir`.
    #[cfg(test)]
    pub(in crate::voice) fn into(dir: &Path) -> Self {
        Self { cuts: Some(dir.into()), tape: None, who: None }
    }

    /// What a real conversation writes.
    pub(in crate::voice) fn of(class: Option<DataClass>, private_chat: Option<bool>) -> Self {
        Self { cuts: crate::pack::machine_dir().ok().filter(|d| Path::is_dir(d)), tape: wanted(eval::default_dir(), class, private_chat), who: None }
    }
}

#[cfg(test)]
#[path = "converse_tape_test.rs"]
mod tests;
