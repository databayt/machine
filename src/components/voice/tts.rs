//! Spoken replies through the operating system's own voices — free, offline, no model.

use std::process::Stdio;

use tokio::{io::AsyncWriteExt, process::Command, sync::Notify};

use super::VoiceError;

static STOP: Notify = Notify::const_new();
const MAX_CHARS: usize = 2000;

/// One installed macOS voice, from `say -v ?`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SayVoice {
    pub name: String,
    pub locale: String,
}

/// Parses `say -v ?` lines like `Majed      ar_001    # مرحبا`.
#[must_use]
pub fn parse_say_voices(list: &str) -> Vec<SayVoice> {
    list.lines()
        .filter_map(|line| {
            let left = line.split_once(" # ").map_or(line, |(l, _)| l).trim_end();
            let (name, locale) = left.rsplit_once(char::is_whitespace)?;
            let (name, locale) = (name.trim(), locale.trim());
            (!name.is_empty() && locale.contains('_')).then(|| SayVoice {
                name: name.into(),
                locale: locale.into(),
            })
        })
        .collect()
}

/// The best installed voice for `lang` (`ar` / `en`): a well-known name first, else any
/// voice of that language.
#[must_use]
pub fn pick_say_voice(voices: &[SayVoice], lang: &str) -> Option<String> {
    let prefix = format!("{lang}_");
    let ok = |v: &&SayVoice| v.locale.to_lowercase().starts_with(&prefix);
    let preferred: &[&str] = if lang == "ar" {
        &["Majed", "Laila", "Tarik"]
    } else {
        &["Samantha", "Alex", "Daniel"]
    };
    // Newer macOS names a voice `Samantha (English (US))`: match the part before ` (`, or the first voice of the language
    // wins, and on this list that is a novelty voice (Albert, Bells, Bubbles…) nobody can follow (databayt/machine#187).
    let base = |v: &SayVoice| v.name.split(" (").next().unwrap_or(&v.name).trim().to_owned();
    preferred
        .iter()
        .find_map(|p| voices.iter().filter(ok).find(|v| base(v) == *p))
        .or_else(|| voices.iter().filter(ok).find(|v| v.name.contains(" (")))
        .or_else(|| voices.iter().find(ok))
        .map(|v| v.name.clone())
}

/// One voice the in-process engine can use (`AVSpeechSynthesisVoice`): its identifier, name, locale (`en-US`, `ar-001`)
/// and quality (1 compact, 2 enhanced, 3 premium).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VoiceInfo {
    pub id: String,
    pub name: String,
    pub locale: String,
    pub quality: i64,
}

/// One installed Windows voice (`VoiceInformation`) as the picker reads it. Windows gives no quality, so the voice the person
/// chose in Settings (3) wins for its language, then a `Natural` one (2), then the rest (1); the name loses its `Microsoft `
/// prefix and ` Desktop` tail (`Microsoft David Desktop` is `David`).
#[must_use]
pub fn win_voice(id: &str, display_name: &str, language: &str, is_default: bool) -> VoiceInfo {
    let name = display_name.strip_prefix("Microsoft ").unwrap_or(display_name);
    let name = name.strip_suffix(" Desktop").unwrap_or(name);
    let quality = if is_default { 3 } else if display_name.contains("Natural") { 2 } else { 1 };
    VoiceInfo { id: id.into(), name: name.trim().into(), locale: language.into(), quality }
}

/// Voices that are a joke or a synthesizer from the past, never the voice of a reply.
const NOVELTY: [&str; 27] = [
    "Albert", "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Wobble", "Fred", "Good News", "Jester", "Organ", "Superstar", "Trinoids", "Whisper",
    "Zarvox", "Junior", "Ralph", "Kathy", "Grandma", "Grandpa", "Eddy", "Flo", "Reed", "Rocko", "Sandy", "Shelley",
];

/// The name without a ` (English (US))` tail.
fn base_name(name: &str) -> &str {
    name.split(" (").next().unwrap_or(name).trim()
}

/// The best installed voice for `lang` (`ar` / `en`), by id: higher quality first, then a well-known name, then a usual
/// region over another. A novelty voice, a voice of another language and a speech-synthesis add-on are never chosen.
#[must_use]
pub fn pick_voice(voices: &[VoiceInfo], lang: &str) -> Option<String> {
    let (names, regions): (&[&str], &[&str]) = if lang == "ar" { (&["Majed", "Maged", "Laila", "Tarik", "Naayf", "Hoda"], &["ar-001", "ar-sa"]) } else { (&["Ava", "Zoe", "Nora", "Samantha", "Daniel", "Zira", "David", "Mark"], &["en-us", "en-gb"]) };
    let locale = |v: &VoiceInfo| v.locale.replace('_', "-").to_lowercase();
    let usable = |v: &&VoiceInfo| {
        let id = v.id.to_lowercase();
        locale(v).split('-').next() == Some(lang) && !NOVELTY.contains(&base_name(&v.name)) && !id.contains("eloquence") && !id.contains("speech.synthesis")
    };
    let rank = |v: &&VoiceInfo| {
        let name = names.iter().position(|n| base_name(&v.name) == *n).unwrap_or(names.len());
        let region = regions.iter().position(|r| locale(v) == *r).unwrap_or(regions.len());
        (std::cmp::Reverse(v.quality), name, region)
    };
    voices.iter().filter(usable).min_by_key(rank).map(|v| v.id.clone())
}

/// Drops what a voice should not read aloud: code blocks, markdown marks, links.
#[must_use]
pub fn clean_for_speech(text: &str) -> String {
    let mut out = String::new();
    let mut in_fence = false;
    for line in text.lines() {
        if line.trim_start().starts_with("```") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        out.push_str(line);
        out.push(' ');
    }
    let no_links: String = out
        .split_whitespace()
        .filter(|w| !(w.starts_with("http://") || w.starts_with("https://")))
        .collect::<Vec<_>>()
        .join(" ");
    let plain: String = no_links
        .chars()
        .filter(|c| !matches!(c, '`' | '*' | '#' | '_' | '>' | '|'))
        .collect();
    plain
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(MAX_CHARS)
        .collect()
}

/// Whether this OS has a speech command, and the Arabic voice it would use (macOS only).
pub async fn availability() -> (bool, Option<String>) {
    if cfg!(target_os = "macos") {
        let voices = list_voices().await;
        return (true, pick_say_voice(&voices, "ar"));
    }
    (cfg!(windows) || which_espeak().is_some() || which_in_path("spd-say").is_some(), None)
}

/// The installed `say` voices, read once (`say -v ?` takes ~2 s) and kept for 10 minutes. The lock is
/// held while reading, so concurrent callers share one run. [`forget_voices`] drops it.
static VOICES: tokio::sync::Mutex<Option<(std::time::Instant, Vec<SayVoice>)>> = tokio::sync::Mutex::const_new(None);

const VOICES_TTL: std::time::Duration = std::time::Duration::from_mins(10);

/// Drops the cached voice list (the engine setting or a model changed).
pub async fn forget_voices() {
    *VOICES.lock().await = None;
}

async fn list_voices() -> Vec<SayVoice> {
    let mut slot = VOICES.lock().await;
    if let Some((at, voices)) = slot.as_ref()
        && at.elapsed() < VOICES_TTL
    {
        return voices.clone();
    }
    let voices = read_voices().await;
    // An empty list is a failed read, not an answer: ask again next time.
    if !voices.is_empty() {
        *slot = Some((std::time::Instant::now(), voices.clone()));
    }
    voices
}

async fn read_voices() -> Vec<SayVoice> {
    match crate::quiet::hidden(Command::new("/usr/bin/say"))
        .args(["-v", "?"])
        .stdin(Stdio::null())
        .output()
        .await
    {
        Ok(o) => parse_say_voices(&String::from_utf8_lossy(&o.stdout)),
        Err(_) => Vec::new(),
    }
}

fn which_in_path(name: &str) -> Option<std::path::PathBuf> {
    std::env::var_os("PATH")
        .into_iter()
        .flat_map(|p| std::env::split_paths(&p).collect::<Vec<_>>())
        .map(|d| d.join(name))
        .find(|p| p.is_file())
}

fn which_espeak() -> Option<std::path::PathBuf> {
    which_in_path("espeak-ng")
}

const WIN_SCRIPT: &str = r"Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$v = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name.StartsWith($env:KUN_LANG) } | Select-Object -First 1
if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }
$s.Speak($env:KUN_SAY)";

/// Speaks `text` (already validated language) and returns when it finishes or `stop` is called.
///
/// # Errors
/// If the speech command is missing or fails to start.
pub async fn speak(text: &str, lang: &str) -> Result<(), VoiceError> {
    let said = clean_for_speech(text);
    if said.is_empty() {
        return Ok(());
    }
    let mut cmd;
    let mut stdin_text = None;
    if cfg!(target_os = "macos") {
        cmd = crate::quiet::hidden(Command::new("/usr/bin/say"));
        if let Some(voice) = pick_say_voice(&list_voices().await, lang) {
            cmd.args(["-v", &voice]);
        }
        cmd.args(["-f", "-"]);
        stdin_text = Some(said);
    } else if cfg!(windows) {
        cmd = crate::quiet::hidden(Command::new("powershell"));
        cmd.args(["-NoProfile", "-NonInteractive", "-Command", WIN_SCRIPT])
            .env("KUN_SAY", said)
            .env("KUN_LANG", lang);
    } else if let Some(bin) = which_espeak() {
        cmd = crate::quiet::hidden(Command::new(bin));
        cmd.args(["-v", lang, "--"]).arg(said);
    } else if let Some(bin) = which_in_path("spd-say") {
        // speech-dispatcher: `-w` waits until the text is spoken, so `stop` can still kill it.
        cmd = crate::quiet::hidden(Command::new(bin));
        cmd.args(["-w", "-l", lang, "--"]).arg(said);
    } else {
        return Err(VoiceError::Speak("no speech engine on this system".into()));
    }
    cmd.stdin(if stdin_text.is_some() {
        Stdio::piped()
    } else {
        Stdio::null()
    })
    .stdout(Stdio::null())
    .stderr(Stdio::null())
    .kill_on_drop(true);
    let mut child = cmd.spawn().map_err(|e| VoiceError::Speak(e.to_string()))?;
    if let (Some(text), Some(mut stdin)) = (stdin_text, child.stdin.take()) {
        stdin
            .write_all(text.as_bytes())
            .await
            .map_err(|e| VoiceError::Speak(e.to_string()))?;
        drop(stdin);
    }
    tokio::select! {
        status = child.wait() => {
            status.map_err(|e| VoiceError::Speak(e.to_string()))?;
        }
        () = STOP.notified() => {
            let _ = child.kill().await;
        }
    }
    Ok(())
}

/// Interrupts any reply being spoken.
pub fn stop() {
    STOP.notify_waiters();
}

#[cfg(test)]
#[path = "tts_test.rs"]
mod tests;
