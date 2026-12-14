//! Voices a sentence into PCM. The fallback is the OS voice: macOS `say` writes a 24 kHz WAV that is read back. Windows
//! renders in-process with its installed voices (`speaker_win.rs`, which reads its WAV with `parse_wav` here), so `say` is
//! not used there. Linux returns an error, so the page shows the text and stays quiet. `actions.rs` picks the speaker
//! through `Arc<dyn Speaker>`: a neural voice is another `Speaker` and one line there; nothing here knows about it.

use super::{
    converse::io::{Speaker, Speech},
    tts,
};

/// The rate asked of `say`.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))] // only the macOS voice uses it
pub(super) const SAY_RATE: u32 = 24_000;

/// Reads the samples of a 16-bit PCM WAV (the first channel when there are several). A data chunk whose size is unset or too
/// big (a streaming writer) runs to the end of the file.
///
/// # Errors
/// What is wrong with the file.
#[cfg_attr(not(any(target_os = "macos", windows)), allow(dead_code))] // only the macOS and Windows voices use it
pub(super) fn parse_wav(bytes: &[u8]) -> Result<Speech, String> {
    if bytes.len() < 12 || &bytes[..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return Err("not a WAV file".into());
    }
    let le16 = |at: usize| u16::from_le_bytes([bytes[at], bytes[at + 1]]);
    let le32 = |at: usize| u32::from_le_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]]);
    let (mut at, mut fmt) = (12, None);
    while at + 8 <= bytes.len() {
        let (id, size) = (&bytes[at..at + 4], le32(at + 4) as usize);
        let body = at + 8;
        if id == b"fmt " && body + 16 <= bytes.len() {
            fmt = Some((le16(body), le16(body + 2), le32(body + 4), le16(body + 14)));
        } else if id == b"data" {
            let (format, channels, rate, bits) = fmt.ok_or("no fmt chunk before the data")?;
            if format != 1 || bits != 16 || channels == 0 {
                return Err(format!("expected 16-bit PCM, got format {format}, {bits} bits"));
            }
            let end = body.saturating_add(size).min(bytes.len());
            let step = usize::from(channels) * 2;
            let pcm = bytes[body..end].chunks_exact(step).map(|f| i16::from_le_bytes([f[0], f[1]])).collect();
            return Ok(Speech { pcm, sample_rate: rate });
        }
        at = body.saturating_add(size).saturating_add(size & 1);
    }
    Err("no audio in the WAV".into())
}

/// Appends `secs` of silence to a sentence, when it has any sound: the pause between two spoken sentences.
#[cfg_attr(not(any(target_os = "macos", windows)), allow(dead_code))] // only the macOS and Windows voices use it
pub(super) fn pad_silence(speech: &mut Speech, secs: f64) {
    if speech.pcm.is_empty() {
        return;
    }
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // a small positive count of samples
    let extra = (secs * f64::from(speech.sample_rate)).round() as usize;
    speech.pcm.resize(speech.pcm.len() + extra, 0);
}

/// The OS voice. Windows does not build it: its voices render in `speaker_win.rs`.
#[derive(Default)]
#[cfg_attr(windows, allow(dead_code))]
pub(super) struct SaySpeaker {
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    voices: std::sync::Mutex<Vec<tts::SayVoice>>,
}

impl SaySpeaker {
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    fn voice(&self, lang: &str) -> Option<String> {
        let mut voices = self.voices.lock().ok()?;
        if voices.is_empty() {
            let out = crate::quiet::hidden(std::process::Command::new("/usr/bin/say")).args(["-v", "?"]).output().ok()?;
            *voices = tts::parse_say_voices(&String::from_utf8_lossy(&out.stdout));
        }
        tts::pick_say_voice(&voices, lang)
    }
}

impl Speaker for SaySpeaker {
    #[cfg(target_os = "macos")]
    fn speak(&self, sentence: &str, lang: &str) -> Result<Speech, String> {
        use std::{io::Write, process::Stdio, sync::atomic::{AtomicU32, Ordering}};
        static N: AtomicU32 = AtomicU32::new(0);
        let said = tts::clean_for_speech(sentence);
        if said.is_empty() {
            return Ok(Speech { pcm: Vec::new(), sample_rate: SAY_RATE });
        }
        let file = std::env::temp_dir().join(format!("kun-say-{}-{}.wav", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
        let mut cmd = crate::quiet::hidden(std::process::Command::new("/usr/bin/say"));
        if let Some(voice) = self.voice(lang) {
            cmd.args(["-v", &voice]);
        }
        cmd.arg("-o").arg(&file).arg(format!("--data-format=LEI16@{SAY_RATE}")).args(["-f", "-"]).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null());
        let mut child = cmd.spawn().map_err(|e| format!("speech: {e}"))?;
        if let Some(mut stdin) = child.stdin.take() {
            stdin.write_all(said.as_bytes()).map_err(|e| format!("speech: {e}"))?;
        }
        let status = child.wait().map_err(|e| format!("speech: {e}"))?;
        let wav = std::fs::read(&file);
        let _ = std::fs::remove_file(&file);
        if !status.success() {
            return Err("speech: say failed".into());
        }
        parse_wav(&wav.map_err(|e| format!("speech: {e}"))?)
    }

    #[cfg(not(target_os = "macos"))]
    fn speak(&self, _sentence: &str, _lang: &str) -> Result<Speech, String> {
        let _ = &self.voices;
        Err("speech: no voice on this system yet, the reply stays text".into())
    }
}

#[cfg(test)]
#[path = "speaker_test.rs"]
mod tests;
