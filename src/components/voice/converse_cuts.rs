//! Why a reply was cut: one line of numbers per cut made by sound, in `~/.kun/machine/voice-cuts.jsonl`. The turn's own
//! line (`turnlog.rs`) leaves before the words of the cut are known, so this has its own file. Numbers and flags only:
//! what was heard is compared with what Kun had said, here, and never written.

use std::{
    fs::OpenOptions,
    io::Write as _,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};

use crate::voice::audio;

const CUTS_FILE: &str = "voice-cuts.jsonl";

/// One cut. Levels are RMS times 10 000, so they stay whole numbers.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(in crate::voice) struct CutRow {
    /// Unix seconds.
    pub at: u64,
    pub v: String,
    /// The sound that cut the reply, up to the cut (it includes 200 ms from before it was loud).
    pub sound_ms: u32,
    pub level: u32,
    /// The detector's idea of the room's level at that moment.
    pub room: u32,
    /// The reply's audio had been playing for this long without a pause.
    pub after_ms: u32,
    /// The sound turned out to hold words.
    pub words: bool,
    /// Of those words, the percent Kun had just said aloud: high means Kun heard itself.
    pub echo: u8,
}

/// The sound at the moment of a cut.
pub(super) struct Sound<'a> {
    pub pcm: &'a [f32],
    pub room: f32,
    pub after_ms: u32,
    /// The number of the piece it belongs to, as the tap numbers pieces.
    pub piece: u32,
}

/// Holds the latest cut until its piece is answered.
#[derive(Default)]
pub(super) struct Cuts {
    dir: Option<PathBuf>,
    open: Option<(u32, CutRow)>,
}

#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // an RMS is 0..1
fn whole(level: f32) -> u32 {
    (level * 10_000.0).round() as u32
}

impl Cuts {
    /// `dir`: where the file goes; `None` writes nothing.
    pub(super) fn new(dir: Option<PathBuf>) -> Self {
        Self { dir, open: None }
    }

    /// The reply was cut by `s`. A cut still waiting for its words had none.
    pub(super) fn cut(&mut self, s: &Sound<'_>) {
        self.end();
        let at = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let sound_ms = u32::try_from(s.pcm.len() / 16).unwrap_or(u32::MAX);
        let row = CutRow { at, v: env!("CARGO_PKG_VERSION").to_owned(), sound_ms, level: whole(audio::rms(s.pcm)), room: whole(s.room), after_ms: s.after_ms, words: false, echo: 0 };
        self.open = Some((s.piece, row));
    }

    /// Piece `n` came back as `heard`, while `said` is what Kun had said aloud. A later piece means the cut's own piece
    /// held no words; an earlier one says nothing about it.
    pub(super) fn words(&mut self, n: u32, heard: &str, said: &str) {
        if let Some((piece, row)) = self.open.as_mut()
            && n >= *piece
        {
            if n == *piece {
                (row.words, row.echo) = (true, echo(heard, said));
            }
            self.end();
        }
    }

    /// Writes the cut that waits, if any. A failed write is only logged.
    fn end(&mut self) {
        if let (Some((_, row)), Some(dir)) = (self.open.take(), &self.dir)
            && let Err(e) = append(dir, &row)
        {
            tracing::debug!("voice cuts: {e}");
        }
    }
}

impl Drop for Cuts {
    fn drop(&mut self) {
        self.end();
    }
}

fn append(dir: &Path, row: &CutRow) -> std::io::Result<()> {
    let line = serde_json::to_string(row)? + "\n";
    OpenOptions::new().create(true).append(true).open(dir.join(CUTS_FILE))?.write_all(line.as_bytes())
}

/// The lowercase words of `text`, split on anything that is not a letter or a digit.
pub(super) fn words(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(str::to_lowercase).collect()
}

/// The percent of the words of `heard` that are in `said`. Case and punctuation do not matter.
pub(super) fn echo(heard: &str, said: &str) -> u8 {
    let (heard, said) = (words(heard), words(said));
    let same = heard.iter().filter(|w| said.contains(w)).count();
    u8::try_from((same * 100).checked_div(heard.len()).unwrap_or(0)).unwrap_or(100)
}

#[cfg(test)]
#[path = "converse_cuts_test.rs"]
mod tests;
