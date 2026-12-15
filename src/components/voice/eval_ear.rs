//! `Kun --voice-eval --ear [DIR]`: replays the live recordings (`DIR/live/*.wav` with their `.json`, `converse_tape::Marks`)
//! through the cut rule twice, the old one (any piece that counts as speech cuts) and the new one (speech that goes on,
//! after the speech gate), and prints what each would have cut while Kun was audible. The same `barge::cuts`, the same
//! gate and the same detector as a conversation, fed in the page's 100 ms chunks. Guide: `EVAL.md`.

use std::{
    fmt::Write as _,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, atomic::AtomicU32},
};

use super::run::{Opts, emit};
use crate::voice::{
    converse::{
        self,
        barge::{self, Rule},
    },
    ear::Ear,
    eval, session,
};

/// What the page sends at a time (100 ms).
const CHUNK: usize = 1_600;
const SAMPLES_PER_MIN: f64 = 960_000.0;

/// Cuts over the playing spans of one recording.
#[derive(Debug, Default, PartialEq, Eq)]
pub(super) struct Cuts {
    pub old: usize,
    pub new: usize,
    /// Samples of Kun's voice.
    pub playing: usize,
}

/// Whisper's own informational lines go to `tracing`; with no app around, keep only its errors on screen.
pub(super) fn show_errors_only() {
    let _ = tracing_subscriber::fmt().with_env_filter(tracing_subscriber::EnvFilter::from_default_env()).with_writer(std::io::stderr).try_init();
}

/// Replays `pcm` with Kun audible in `playing` (sample spans): cuts by each rule, each with its own detector.
pub(super) fn replay(pcm: &[f32], playing: &[(usize, usize)], mut ear: Ear) -> Cuts {
    let vad_cfg = session::vad::VadConfig { early: 0, ..converse::session_config(0, Arc::new(AtomicU32::new(0)), None, String::new()).vad };
    let (mut old, mut new) = (session::vad::Vad::new(vad_cfg), session::vad::Vad::new(vad_cfg));
    let (mut b_old, mut b_new, mut at) = (false, false, 0);
    let mut cuts = Cuts { playing: playing.iter().map(|(a, b)| b - a).sum(), ..Cuts::default() };
    let spoke = |v: &session::vad::Vad, outs: &[session::vad::Out]| outs.iter().any(|o| matches!(o, session::vad::Out::Piece(_))) || v.current().is_some();
    for chunk in pcm.chunks(CHUNK) {
        let on = playing.iter().any(|&(a, b)| at >= a && at + chunk.len() <= b);
        at += chunk.len();
        let outs = old.push(chunk);
        cuts.old += usize::from(barge::cuts(&mut b_old, spoke(&old, &outs), on, old.take_peak(), Rule::Old));
        let marks = barge::marks_over_kun(ear.push(chunk), on);
        let outs = new.push_marked(chunk, &marks);
        cuts.new += usize::from(barge::cuts(&mut b_new, spoke(&new, &outs), on, new.take_peak(), Rule::New));
    }
    cuts
}

/// The table for the recordings in `dir/live`, or why there is none.
fn table(dir: &Path) -> Result<String, String> {
    let live = dir.join("live");
    let mut wavs: Vec<PathBuf> = fs::read_dir(&live)
        .map_err(|e| format!("لا تسجيلات في {0} · no recordings in {0}: {e}", live.display()))?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == "wav"))
        .collect();
    wavs.sort();
    if wavs.is_empty() {
        return Err(format!("لا تسجيلات في {0} · no recordings in {0}", live.display()));
    }
    let gate_on = converse::gate_loads();
    let mut out = format!("ear {} · {}\n\nfile  minutes  playing  recorded  old rule  new rule   (cuts while Kun was audible)\n", if gate_on { "on" } else { "OFF (no speech model: the new rule hears every sound as speech)" }, live.display());
    for wav in wavs {
        let name = wav.file_name().map_or_else(String::new, |n| n.to_string_lossy().into_owned());
        let (pcm, _) = match eval::read_wav(&wav) {
            Ok(v) => v,
            Err(e) => {
                let _ = writeln!(out, "{name}  skipped: {e}");
                continue;
            }
        };
        let marks: Result<serde_json::Value, String> = fs::read_to_string(wav.with_extension("json")).map_err(|e| e.to_string()).and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string()));
        let Ok(marks) = marks else {
            let _ = writeln!(out, "{name}  skipped: no readable .json beside it");
            continue;
        };
        let spans: Vec<(usize, usize)> = serde_json::from_value(marks["playing"].clone()).unwrap_or_default();
        let recorded = marks["cuts"].as_array().map_or(0, Vec::len);
        let c = replay(&pcm, &spans, converse::gate(&session::vad::VadConfig::default()));
        let _ = writeln!(out, "{name}  {:.2}  {:.2}  {recorded}  {}  {}", count(pcm.len()) / SAMPLES_PER_MIN, count(c.playing) / SAMPLES_PER_MIN, c.old, c.new);
    }
    Ok(out)
}

#[allow(clippy::cast_precision_loss)]
fn count(n: usize) -> f64 {
    n as f64
}

pub(super) fn main(o: &Opts) -> i32 {
    let Some(dir) = o.dir.as_deref().map(PathBuf::from).or_else(eval::default_dir) else {
        emit("لا مجلد منزل · no home folder to look in", o.out.as_deref());
        return 1;
    };
    match table(&dir) {
        Ok(text) => {
            emit(&text, o.out.as_deref());
            0
        }
        Err(why) => {
            emit(&why, o.out.as_deref());
            1
        }
    }
}

#[cfg(test)]
#[path = "eval_ear_test.rs"]
mod tests;
