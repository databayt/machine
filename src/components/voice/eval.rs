//! The speech-to-text scorecard: `Kun --voice-eval` runs a folder of clips through today's real dictation
//! path and prints word error rate per language tag, product-name accuracy and seconds per clip. Guide: `EVAL.md`.
//!
//! This file holds the pure scoring, and its definitions are frozen: every later speech change is judged against
//! them. Both sides are normalised (`normalise`), split on whitespace, and aligned by word-level Levenshtein
//! distance. WER is pooled over a group: (substitutions + deletions + insertions) divided by reference words.
//! `eval_clips.rs` reads clips, `eval_run.rs` runs them, `eval_lang.rs` probes the wrong page language, `eval_stream.rs` is the conversation path and
//! `eval_report.rs` pools and prints.

#[path = "eval_arm.rs"]
mod arm;
#[path = "eval_clean.rs"]
mod clean;
#[path = "eval_clips.rs"]
mod clips;
#[path = "eval_ear.rs"]
mod ear;
#[path = "eval_lang.rs"]
mod lang;
#[path = "eval_one.rs"]
mod one;
#[path = "eval_paced.rs"]
mod paced;
#[path = "eval_report.rs"]
mod report;
#[path = "eval_run.rs"]
mod run;
#[path = "eval_stream.rs"]
mod stream;

pub use clips::{WavError, capture_allowed, capture_wanted, default_dir, read_wav, save_capture, wav_bytes, write_wav};
#[cfg(test)]
pub(super) use clips::{discover, load_names};

use serde::Serialize;

/// Runs `Kun --voice-eval …` when `args` (without the program name) starts with it. `Some(code)` is the exit code.
#[must_use]
pub fn main(args: &[String]) -> Option<i32> {
    match args.split_first() {
        Some((first, rest)) if first == "--voice-eval" && rest.iter().any(|a| a == "--clean") => Some(clean::main(rest)),
        Some((first, rest)) if first == "--voice-eval" && rest.iter().any(|a| a == "--meeting") => Some(crate::meeting::replay::main(rest)),
        _ => run::main(args),
    }
}

/// Lowercase text with every Arabic variant folded to one spelling and every mark a space.
///
/// Lowercased; every punctuation mark and symbol (ASCII and Arabic) becomes a space; Arabic diacritics
/// U+064B to U+065F, U+0670 and the tatweel U+0640 are dropped; `أ إ آ ٱ` fold to `ا`, `ى` to `ي`, `ة` to `ه`;
/// Arabic-Indic digits become `0` to `9`.
#[must_use]
pub fn normalise(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '\u{064B}'..='\u{065F}' | '\u{0670}' | '\u{0640}' => {}
            // alef with hamza above, hamza below, madda, and alef wasla
            '\u{0623}' | '\u{0625}' | '\u{0622}' | '\u{0671}' => out.push('\u{0627}'),
            // alef maksura -> yeh
            '\u{0649}' => out.push('\u{064A}'),
            // teh marbuta -> heh
            '\u{0629}' => out.push('\u{0647}'),
            '\u{0660}'..='\u{0669}' => out.push(char::from_digit(u32::from(c) - 0x0660, 10).unwrap_or(' ')),
            c if c.is_alphanumeric() => out.extend(c.to_lowercase()),
            _ => out.push(' '),
        }
    }
    out
}

/// The normalised words of `text`.
#[must_use]
pub fn words(text: &str) -> Vec<String> {
    normalise(text).split_whitespace().map(str::to_owned).collect()
}

/// Word-level edit distance (substitutions + deletions + insertions) and the length of the reference.
#[must_use]
pub fn word_errors(reference: &str, hypothesis: &str) -> (usize, usize) {
    let (r, h) = (words(reference), words(hypothesis));
    let mut row: Vec<usize> = (0..=h.len()).collect();
    for (i, rw) in r.iter().enumerate() {
        let mut diag = row[0];
        row[0] = i + 1;
        for (j, hw) in h.iter().enumerate() {
            let up = row[j + 1];
            row[j + 1] = (diag + usize::from(rw != hw)).min(up + 1).min(row[j] + 1);
            diag = up;
        }
    }
    (row[h.len()], r.len())
}

/// Errors divided by reference words (an empty reference counts as one word).
#[must_use]
#[allow(clippy::cast_precision_loss)]
pub fn wer(errors: usize, reference_words: usize) -> f64 {
    errors as f64 / reference_words.max(1) as f64
}

/// The language a clip is spoken in, from its file name.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    /// Arabic.
    Ar,
    /// English.
    En,
    /// Arabic with English product names and terms.
    Mixed,
}

impl Lang {
    /// The tag as written in a file name.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Ar => "ar",
            Self::En => "en",
            Self::Mixed => "mixed",
        }
    }

    /// The page's language hint: `mixed` is dictated on the Arabic page.
    #[must_use]
    pub const fn hint(self) -> &'static str {
        match self {
            Self::En => "en",
            Self::Ar | Self::Mixed => "ar",
        }
    }
}

/// What a clip's file name says about it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Tags {
    /// Exactly one of `ar`, `en`, `mixed`.
    pub lang: Lang,
    /// The `names` tag: the clip is about product names.
    pub names: bool,
    /// The `noisy` tag: recorded in a loud room.
    pub noisy: bool,
}

/// Why a file name cannot be scored.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum TagError {
    /// No `ar`, `en` or `mixed` part.
    #[error("بلا وسم لغة (ar أو en أو mixed) · no language tag (ar, en or mixed)")]
    NoLanguage,
    /// More than one of them.
    #[error("أكثر من وسم لغة · more than one language tag")]
    TwoLanguages,
}

/// Reads the tags from the dash-separated parts of a clip name; other parts (speaker, number) are free.
///
/// # Errors
/// If the name carries no language tag, or more than one.
pub fn parse_tags(stem: &str) -> Result<Tags, TagError> {
    let lower = stem.to_lowercase();
    let mut langs = lower.split('-').filter_map(|p| match p {
        "ar" => Some(Lang::Ar),
        "en" => Some(Lang::En),
        "mixed" => Some(Lang::Mixed),
        _ => None,
    });
    let lang = langs.next().ok_or(TagError::NoLanguage)?;
    if langs.next().is_some() {
        return Err(TagError::TwoLanguages);
    }
    let has = |tag: &str| lower.split('-').any(|p| p == tag);
    Ok(Tags { lang, names: has("names"), noisy: has("noisy") })
}

/// The product names counted when the clip folder has no `names.txt`.
pub const DEFAULT_NAMES: [&str; 8] = ["hogwarts", "mkan", "balqalam", "بالقلم", "kun", "souq", "shifa", "databayt"];

/// The default names, normalised.
#[must_use]
pub fn default_names() -> Vec<String> {
    parse_names(&DEFAULT_NAMES.join("\n"))
}

/// A `names.txt` (one name per line), normalised; blank lines and repeats are dropped.
#[must_use]
pub fn parse_names(raw: &str) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for line in raw.lines() {
        let name = words(line).join(" ");
        if !name.is_empty() && !names.contains(&name) {
            names.push(name);
        }
    }
    names
}

/// One name in one clip, or summed over many.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NameTally {
    /// The normalised name.
    pub name: String,
    /// Occurrences in the normalised reference.
    pub total: usize,
    /// Occurrences the hypothesis also carries: `min(reference, hypothesis)` per clip.
    pub hits: usize,
}

fn occurrences(text: &[String], name: &[String]) -> usize {
    if name.is_empty() {
        return 0;
    }
    text.windows(name.len()).filter(|w| *w == name).count()
}

/// Per name that the reference says at least once: how many times, and how many the hypothesis kept.
#[must_use]
pub fn name_tallies(reference: &str, hypothesis: &str, names: &[String]) -> Vec<NameTally> {
    let (r, h) = (words(reference), words(hypothesis));
    names
        .iter()
        .filter_map(|name| {
            let parts = words(name);
            let total = occurrences(&r, &parts);
            (total > 0).then(|| NameTally { name: parts.join(" "), total, hits: total.min(occurrences(&h, &parts)) })
        })
        .collect()
}

#[cfg(test)]
#[path = "eval_test.rs"]
mod tests;
