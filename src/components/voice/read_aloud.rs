//! The read-aloud test set: sixty sentences the person reads once, kept on this computer as the locked set that judges every
//! later speech change (`EVAL.md`). It is a folder the scorecard reads as it is: `<id>.wav`, `<id>.txt`, `names.txt`, plus
//! `set.json`, which freezes the sentences the first time the screen opens, because the names in them come from kun's list
//! and that list changes. Saving a sentence again replaces its clip; once the set is locked nothing in it changes.

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
};

use serde::{Deserialize, Serialize};

use super::{
    audio, eval,
    lexicon::{Kind, Lexicon},
    lexicon_cache::write_private,
    lexicon_common::{Script, script_of},
    namefix,
    types::{ReadLine, ReadSet, VoiceError},
};

const BANK: &str = include_str!("read-bank.txt");
/// Shorter than this is a slip of the button, longer is a microphone left on.
const MIN_SECS: f32 = 1.5;
const MAX_SECS: f32 = 30.0;
const MAX_TEXT: usize = 300;
const DISK: VoiceError = VoiceError::Invalid("تعذّر الحفظ على هذا الجهاز · could not save on this computer");
const LOCKED: VoiceError = VoiceError::Invalid("المجموعة مقفلة · the set is locked");
const UNKNOWN: VoiceError = VoiceError::Invalid("جملة غير معروفة · unknown sentence");

/// One writer at a time: an edit, a save and a lock all touch `set.json` or rely on it.
static WRITING: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Line {
    id: String,
    text: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct Frozen {
    lines: Vec<Line>,
    #[serde(default)]
    locked: bool,
}

/// The folder of the set: under the clip folder, so a capture's unchecked drafts are never scored with it.
#[must_use]
pub(super) fn folder() -> Option<PathBuf> {
    eval::default_dir().map(|d| d.join("read"))
}

fn bank() -> impl Iterator<Item = (&'static str, &'static str)> {
    BANK.lines().filter(|l| !l.starts_with('#')).filter_map(|l| l.split_once('|'))
}

/// A name a person can read aloud in a sentence of `script`: its letters alone, and not one the name fixer would change.
fn readable(name: &str, script: Script, lex: &Lexicon) -> bool {
    !name.contains('\u{0640}')
        && name.chars().count() <= 40
        && name.split(' ').count() <= 5
        && name.chars().all(|c| c == ' ' || script_of(c) == Some(script))
        && namefix::fix_with(name, lex) == name
}

fn names_for(slot: &str, script: Script, lex: &Lexicon) -> Vec<String> {
    let person = slot == "{person}";
    let kind = [if person { Kind::Person } else { Kind::Client }];
    // "madares almuhandesen" is Arabic in Latin letters: an English sentence wants a name that says school.
    let fits = |n: &str| person || script == Script::Arabic && n.starts_with("مد") || n.to_lowercase().contains("school");
    let mut names: Vec<String> = lex.of_kinds(&kind).filter(|n| readable(n, script, lex) && fits(n)).map(str::to_owned).collect();
    if names.is_empty() {
        let plain = match (person, script) {
            (true, Script::Arabic) => "هويدا",
            (true, Script::Latin) => "the manager",
            (false, Script::Arabic) => "المدرسة",
            (false, Script::Latin) => "the school",
        };
        names.push(plain.to_owned());
    }
    names
}

/// The sentences with the names filled in, each name of a kind taken in turn, and the names used.
fn fill(lex: &Lexicon) -> (Vec<Line>, Vec<String>) {
    let (mut turn, mut used) = (HashMap::<(&str, bool), usize>::new(), Vec::new());
    let mut lines = Vec::new();
    for (id, template) in bank() {
        let script = if id.starts_with("en-") { Script::Latin } else { Script::Arabic };
        let mut text = template.to_owned();
        for slot in ["{person}", "{school}"] {
            if !text.contains(slot) {
                continue;
            }
            let names = names_for(slot, script, lex);
            let at = turn.entry((slot, script == Script::Latin)).or_default();
            let name = &names[*at % names.len()];
            *at += 1;
            text = text.replace(slot, name);
            used.push(name.clone());
        }
        // A sentence that begins with "the school" begins with a capital.
        let mut cs = text.chars();
        let text = cs.next().map(|c| c.to_uppercase().chain(cs).collect()).unwrap_or_default();
        lines.push(Line { id: id.to_owned(), text });
    }
    (lines, used)
}

fn store(dir: &Path, set: &Frozen) -> Result<(), VoiceError> {
    let bytes = serde_json::to_vec_pretty(set).map_err(|_| DISK)?;
    write_private(&dir.join("set.json"), &bytes).map_err(|_| DISK)
}

/// The frozen set, made from `lex` when there is none. A damaged `set.json` is an error: a new one would change the sentences
/// under clips that are already recorded.
fn open(dir: &Path, lex: &Lexicon) -> Result<Frozen, VoiceError> {
    let file = dir.join("set.json");
    match std::fs::read(&file) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| VoiceError::Invalid("ملف الجمل تالف · the sentence file is damaged")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            let (lines, used) = fill(lex);
            let set = Frozen { lines, locked: false };
            let names = eval::DEFAULT_NAMES.iter().map(|n| (*n).to_owned()).chain(used).collect::<Vec<_>>().join("\n");
            write_private(&dir.join("names.txt"), names.as_bytes()).map_err(|_| DISK)?;
            store(dir, &set)?;
            Ok(set)
        }
        Err(_) => Err(DISK),
    }
}

/// `set.json` as it is now, when it may still change and holds `id`; with the sentence's place.
fn writable(dir: &Path, lex: &Lexicon, id: &str) -> Result<(Frozen, usize), VoiceError> {
    let set = open(dir, lex)?;
    if set.locked {
        return Err(LOCKED);
    }
    let at = set.lines.iter().position(|l| l.id == id).ok_or(UNKNOWN)?;
    Ok((set, at))
}

fn shown(dir: &Path, set: Frozen) -> ReadSet {
    let recorded = |id: &str| dir.join(format!("{id}.wav")).is_file() && dir.join(format!("{id}.txt")).is_file();
    let lines: Vec<ReadLine> = set.lines.into_iter().map(|l| ReadLine { recorded: recorded(&l.id), arabic: !l.id.starts_with("en-"), id: l.id, text: l.text }).collect();
    ReadSet { lines, locked: set.locked, folder: dir.display().to_string() }
}

/// The sentences and which are recorded.
///
/// # Errors
/// If the folder cannot be read or written.
pub(super) fn list(dir: &Path, lex: &Lexicon) -> Result<ReadSet, VoiceError> {
    let _one = WRITING.lock().unwrap_or_else(PoisonError::into_inner);
    Ok(shown(dir, open(dir, lex)?))
}

/// Saves what the microphone gave (`samples` at its own `rate`) as the clip of `id`, replacing an earlier one.
///
/// # Errors
/// A clip too short, too long or silent, a locked set, an unknown sentence, a disk failure.
#[allow(clippy::cast_precision_loss)]
pub(super) fn save(dir: &Path, lex: &Lexicon, id: &str, samples: &[f32], rate: u32) -> Result<ReadSet, VoiceError> {
    if !(8_000..=96_000).contains(&rate) {
        return Err(VoiceError::Invalid("sample rate"));
    }
    let secs = samples.len() as f32 / rate as f32;
    if secs < MIN_SECS {
        return Err(VoiceError::TooShort);
    }
    if secs > MAX_SECS {
        return Err(VoiceError::Invalid("التسجيل أطول من نصف دقيقة · the recording is longer than half a minute"));
    }
    if audio::rms(samples) < audio::SILENCE_RMS {
        return Err(VoiceError::Silence);
    }
    let _one = WRITING.lock().unwrap_or_else(PoisonError::into_inner);
    let (set, at) = writable(dir, lex, id)?;
    write_private(&dir.join(format!("{id}.txt")), set.lines[at].text.as_bytes()).map_err(|_| DISK)?;
    write_private(&dir.join(format!("{id}.wav")), &eval::wav_bytes(samples, rate)).map_err(|_| DISK)?;
    Ok(shown(dir, set))
}

/// Changes the words of `id`, and the reference of its clip when there is one: the text is what was said.
///
/// # Errors
/// An empty or very long text, a locked set, an unknown sentence, a disk failure.
pub(super) fn edit(dir: &Path, lex: &Lexicon, id: &str, text: &str) -> Result<ReadSet, VoiceError> {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if eval::words(&text).is_empty() || text.chars().count() > MAX_TEXT {
        return Err(VoiceError::Invalid("اكتب جملة قصيرة · write one short sentence"));
    }
    let _one = WRITING.lock().unwrap_or_else(PoisonError::into_inner);
    let (mut set, at) = writable(dir, lex, id)?;
    text.clone_into(&mut set.lines[at].text);
    store(dir, &set)?;
    if dir.join(format!("{id}.wav")).is_file() {
        write_private(&dir.join(format!("{id}.txt")), text.as_bytes()).map_err(|_| DISK)?;
    }
    Ok(shown(dir, set))
}

/// The WAV of one sentence, to listen to.
///
/// # Errors
/// An unknown sentence, or one with no clip.
pub(super) fn clip(dir: &Path, lex: &Lexicon, id: &str) -> Result<Vec<u8>, VoiceError> {
    if !open(dir, lex)?.lines.iter().any(|l| l.id == id) {
        return Err(UNKNOWN);
    }
    std::fs::read(dir.join(format!("{id}.wav"))).map_err(|_| VoiceError::Invalid("لا تسجيل بعد · nothing recorded yet"))
}

/// Locks the set when every sentence is recorded. There is no unlock: a set that can change proves nothing.
///
/// # Errors
/// If a sentence is missing, or the file cannot be written.
pub(super) fn lock(dir: &Path, lex: &Lexicon) -> Result<ReadSet, VoiceError> {
    let _one = WRITING.lock().unwrap_or_else(PoisonError::into_inner);
    let mut set = open(dir, lex)?;
    if shown(dir, set.clone()).lines.iter().any(|l| !l.recorded) {
        return Err(VoiceError::Invalid("بقيت جمل لم تُسجَّل · some sentences are not recorded yet"));
    }
    set.locked = true;
    store(dir, &set)?;
    Ok(shown(dir, set))
}

#[cfg(test)]
#[path = "read_aloud_test.rs"]
mod tests;
