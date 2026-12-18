//! Clips for the scorecard: finding `name.wav` + `name.txt` pairs, reading 16-bit PCM WAV at any rate, writing one,
//! and the small helpers of capture mode (clips saved from real dictation, to be corrected by hand).

use std::{
    fs, io,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::Serialize;

use super::{Tags, default_names, parse_names, parse_tags, words};
use crate::pack::DataClass;

/// Why a WAV file cannot be read.
#[derive(Debug, thiserror::Error)]
pub enum WavError {
    /// The file could not be read.
    #[error("تعذّرت قراءة الملف · cannot read the file: {0}")]
    Read(String),
    /// Not a RIFF/WAVE file.
    #[error("ليس ملف WAV · not a RIFF/WAVE file")]
    NotWav,
    /// Any encoding but 16-bit PCM, mono or stereo.
    #[error("ترميز غير مدعوم، المطلوب PCM بدقة 16 بت أحادي أو ثنائي · unsupported encoding: need 16-bit PCM, mono or stereo")]
    Unsupported,
    /// No `data` chunk, or an empty one.
    #[error("لا بيانات صوت · no audio data")]
    NoData,
}

/// A clip that was found but cannot be scored, and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(in crate::voice) struct Skip {
    pub(in crate::voice) name: String,
    pub(in crate::voice) reason: String,
}

/// One scoreable clip: its WAV, the reference text and the tags of its name.
#[derive(Debug, Clone)]
pub(in crate::voice) struct Found {
    pub(in crate::voice) name: String,
    pub(in crate::voice) wav: PathBuf,
    pub(in crate::voice) reference: String,
    pub(in crate::voice) tags: Tags,
}

/// What a folder holds.
#[derive(Debug, Default)]
pub(in crate::voice) struct Discovery {
    pub(in crate::voice) clips: Vec<Found>,
    pub(in crate::voice) skipped: Vec<Skip>,
}

/// The clip folder: the argument, else the environment (`KUN_VOICE_EVAL`), else the default.
#[must_use]
pub(super) fn resolve_dir(arg: Option<&str>, env: Option<&str>, default: Option<PathBuf>) -> Option<PathBuf> {
    let set = |v: Option<&str>| v.filter(|s| !s.trim().is_empty()).map(PathBuf::from);
    set(arg).or_else(|| set(env)).or(default)
}

/// The clip folder when none is named: `$KUN_VOICE_EVAL`, else `voice-eval` under the machine folder.
#[must_use]
pub fn default_dir() -> Option<PathBuf> {
    let env = std::env::var("KUN_VOICE_EVAL").ok();
    resolve_dir(None, env.as_deref(), crate::pack::machine_dir().ok().map(|d| d.join("voice-eval")))
}

/// Every `name.wav` in `dir` with its `name.txt` and tags, sorted by name; the rest is listed as skipped.
///
/// # Errors
/// If the folder cannot be read.
pub(in crate::voice) fn discover(dir: &Path) -> io::Result<Discovery> {
    let mut wavs: Vec<PathBuf> = fs::read_dir(dir)?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("wav")))
        .collect();
    wavs.sort();
    let mut found = Discovery::default();
    for wav in wavs {
        let Some(name) = wav.file_stem().map(|s| s.to_string_lossy().into_owned()) else { continue };
        let skip = |reason: String| Skip { name: name.clone(), reason };
        let Ok(reference) = fs::read_to_string(wav.with_extension("txt")) else {
            found.skipped.push(skip("لا ملف .txt · no .txt file".into()));
            continue;
        };
        if words(&reference).is_empty() {
            found.skipped.push(skip("مرجع فارغ · empty reference".into()));
            continue;
        }
        match parse_tags(&name) {
            Ok(tags) => found.clips.push(Found { name: name.clone(), wav, reference, tags }),
            Err(e) => found.skipped.push(skip(e.to_string())),
        }
    }
    Ok(found)
}

/// The names to count: `names.txt` in the folder when it has any, else the default list.
#[must_use]
pub(in crate::voice) fn load_names(dir: &Path) -> Vec<String> {
    fs::read_to_string(dir.join("names.txt"))
        .ok()
        .map(|t| parse_names(&t))
        .filter(|n| !n.is_empty())
        .unwrap_or_else(default_names)
}

struct Fmt {
    channels: u16,
    rate: u32,
}

fn parse_fmt(body: &[u8]) -> Option<Fmt> {
    let u16_at = |i: usize| body.get(i..i + 2).map(|b| u16::from_le_bytes([b[0], b[1]]));
    let rate = body.get(4..8).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))?;
    let (tag, channels, bits) = (u16_at(0)?, u16_at(2)?, u16_at(14)?);
    (tag == 1 && bits == 16 && (1..=2).contains(&channels) && rate > 0).then_some(Fmt { channels, rate })
}

/// Mono samples in -1..1 and the sample rate, from the bytes of a 16-bit PCM WAV (stereo is averaged; chunks
/// such as `LIST` are skipped).
///
/// # Errors
/// If the bytes are not a WAV, use another encoding, or hold no audio.
pub(super) fn parse_wav(b: &[u8]) -> Result<(Vec<f32>, u32), WavError> {
    if !b.starts_with(b"RIFF") || b.get(8..12) != Some(b"WAVE".as_slice()) {
        return Err(WavError::NotWav);
    }
    let (mut at, mut fmt, mut data) = (12_usize, None, None);
    while let Some(head) = b.get(at..at.saturating_add(8)) {
        let size = usize::try_from(u32::from_le_bytes([head[4], head[5], head[6], head[7]])).unwrap_or(usize::MAX);
        let start = at + 8;
        let body = b.get(start..start.saturating_add(size).min(b.len())).unwrap_or_default();
        match &head[..4] {
            b"fmt " => fmt = parse_fmt(body),
            b"data" => data = Some(body),
            _ => {}
        }
        at = start.saturating_add(size).saturating_add(size & 1);
    }
    let fmt: Fmt = fmt.ok_or(WavError::Unsupported)?;
    let data: &[u8] = data.ok_or(WavError::NoData)?;
    let channels = f32::from(fmt.channels);
    let samples: Vec<f32> = data
        .chunks_exact(2 * usize::from(fmt.channels))
        .map(|frame| {
            let sum: f32 = frame.as_chunks::<2>().0.iter().map(|s| f32::from(i16::from_le_bytes(*s))).sum();
            sum / channels / 32_768.0
        })
        .collect();
    if samples.is_empty() {
        return Err(WavError::NoData);
    }
    Ok((samples, fmt.rate))
}

/// Reads a 16-bit PCM WAV file at its own sample rate.
///
/// # Errors
/// If the file cannot be read or is not a usable 16-bit PCM WAV.
pub fn read_wav(path: &Path) -> Result<(Vec<f32>, u32), WavError> {
    parse_wav(&fs::read(path).map_err(|e| WavError::Read(e.to_string()))?)
}

/// The bytes of a 16-bit PCM mono WAV.
#[must_use]
#[allow(clippy::cast_possible_truncation)]
pub fn wav_bytes(samples: &[f32], rate: u32) -> Vec<u8> {
    let samples = &samples[..samples.len().min(1 << 30)];
    let data_len = u32::try_from(samples.len() * 2).unwrap_or(u32::MAX);
    let mut b = Vec::with_capacity(44 + samples.len() * 2);
    b.extend_from_slice(b"RIFF");
    b.extend_from_slice(&data_len.saturating_add(36).to_le_bytes());
    b.extend_from_slice(b"WAVEfmt ");
    for word in [16_u32.to_le_bytes(), [1, 0, 1, 0], rate.to_le_bytes(), rate.saturating_mul(2).to_le_bytes()] {
        b.extend_from_slice(&word);
    }
    b.extend_from_slice(&[2, 0, 16, 0]);
    b.extend_from_slice(b"data");
    b.extend_from_slice(&data_len.to_le_bytes());
    for s in samples {
        b.extend_from_slice(&((s.clamp(-1.0, 1.0) * 32_767.0).round() as i16).to_le_bytes());
    }
    b
}

/// Writes `samples` as a 16-bit PCM mono WAV at `rate`.
///
/// # Errors
/// If the file cannot be written.
pub fn write_wav(path: &Path, samples: &[f32], rate: u32) -> io::Result<()> {
    fs::write(path, wav_bytes(samples, rate))
}

/// Capture mode is on when a file named `RECORD` sits in the clip folder.
#[must_use]
pub fn capture_wanted(dir: &Path) -> bool {
    dir.join("RECORD").exists()
}

/// Only an open chat of an own-data department may save audio: clips are pooled across teammates, so a private
/// department's audio and a private chat's audio are never kept, and a class that could not be read is refused.
#[must_use]
pub fn capture_allowed(class: Option<DataClass>, private_chat: bool) -> bool {
    !private_chat && matches!(class, Some(DataClass::Own))
}

/// Saves one dictation as `<lang>-cap-<unix seconds>.wav` and a `.txt` with the draft transcript, for the person to
/// correct by hand. The folder is created when missing. `lang` is cut to letters and digits (it names a file).
///
/// # Errors
/// If the folder or either file cannot be written.
pub fn save_capture(dir: &Path, samples: &[f32], rate: u32, lang: &str, draft: &str) -> io::Result<PathBuf> {
    fs::create_dir_all(dir)?;
    let lang: String = lang.chars().filter(char::is_ascii_alphanumeric).collect::<String>().to_lowercase();
    let lang = if lang.is_empty() { "auto".to_owned() } else { lang };
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let wav = dir.join(format!("{lang}-cap-{secs}.wav"));
    write_wav(&wav, samples, rate)?;
    fs::write(wav.with_extension("txt"), draft)?;
    Ok(wav)
}
