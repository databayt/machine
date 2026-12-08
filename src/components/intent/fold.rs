//! intent — folding: words, offsets and the dictionary fixes, as the page does them
//! (`chat/keywords.ts`: `normWord`, `tokenize`; `gate/pure.ts`: `bare`, `find`, `correct`).
//!
//! The page counts in UTF-16 units and compares strings by them; Rust counts bytes. Everything that leaves
//! this module as a number or an order (offsets, lengths, sort order) is therefore in the page's terms.

use std::{
    cmp::Ordering,
    collections::{BTreeMap, HashMap, HashSet},
    sync::LazyLock,
};

use icu_normalizer::ComposingNormalizerBorrowed;
use regex::Regex;
use serde::Serialize;

static WORD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\p{L}\p{N}\p{M}]+").expect("the word pattern is valid"));

const NFC: ComposingNormalizerBorrowed<'static> = ComposingNormalizerBorrowed::new_nfc();

/// The page's `String.length`: UTF-16 units.
#[must_use]
pub fn utf16_len(s: &str) -> usize {
    s.chars().map(char::len_utf16).sum()
}

/// The page's `a < b` on strings: by UTF-16 unit, which differs from the byte order above U+D7FF.
#[must_use]
pub fn cmp16(a: &str, b: &str) -> Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

/// `Math.round`: halves go up (towards positive infinity), also below zero, where `f64::round` goes away from zero.
#[must_use]
pub fn js_round(x: f64) -> f64 {
    let floor = x.floor();
    if x - floor >= 0.5 { floor + 1.0 } else { floor }
}

/// What the page's `\s` and `trim()` call white space (not Rust's: it has U+0085 and lacks U+FEFF).
#[must_use]
pub const fn is_js_space(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}'
    )
}

/// `String.prototype.trim`.
#[must_use]
pub fn js_trim(s: &str) -> &str {
    s.trim_matches(is_js_space)
}

/// The text's words as `text.trim().split(/\s+/).filter(Boolean)` gives them.
pub fn js_words(text: &str) -> impl Iterator<Item = &str> {
    text.split(is_js_space).filter(|w| !w.is_empty())
}

const fn is_mark(c: char) -> bool {
    matches!(c, '\u{64b}'..='\u{65f}' | '\u{670}' | '\u{640}' | '\u{610}'..='\u{61a}')
}

/// One word, folded: lowercase, no diacritics or tatweel, alef forms joined, ة→ه, ى→ي, a leading "ال" dropped.
#[must_use]
pub fn norm_word(w: &str) -> String {
    let lower = NFC.normalize(w).to_lowercase();
    let mut s = String::with_capacity(lower.len());
    for c in lower.chars() {
        match c {
            c if is_mark(c) => {}
            'أ' | 'إ' | 'آ' | 'ٱ' => s.push('ا'),
            'ة' => s.push('ه'),
            'ى' => s.push('ي'),
            c => s.push(c),
        }
    }
    if utf16_len(&s) > 4
        && let Some(rest) = s.strip_prefix("ال")
    {
        return rest.to_owned();
    }
    s
}

/// One word of a text: folded, with its offsets in UTF-16 units and in bytes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Token {
    pub norm: String,
    /// `[start, end)` in UTF-16 units, as the page reports them.
    pub start: usize,
    pub end: usize,
    /// The same span in bytes, for slicing the Rust string.
    #[serde(skip)]
    pub bytes: (usize, usize),
}

/// Words (letters, numbers, marks) with their offsets. A word that folds to nothing (a lone tatweel) is dropped.
#[must_use]
pub fn tokenize(text: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let (mut byte, mut unit) = (0, 0);
    for m in WORD.find_iter(text) {
        unit += utf16_len(&text[byte..m.start()]);
        let start = unit;
        unit += utf16_len(m.as_str());
        byte = m.end();
        let norm = norm_word(m.as_str());
        if !norm.is_empty() {
            out.push(Token { norm, start, end: unit, bytes: (m.start(), m.end()) });
        }
    }
    out
}

/// The folded words of a term (`wordsOf`).
#[must_use]
pub fn words_of(term: &str) -> Vec<String> {
    tokenize(term).into_iter().map(|t| t.norm).collect()
}

/// An Arabic word with its one-letter prefix (و ب ل ف ك) taken off, folded again; other words unchanged.
#[must_use]
pub fn bare(norm: &str) -> String {
    if utf16_len(norm) >= 5
        && let Some(first) = norm.chars().next()
        && matches!(first, 'و' | 'ب' | 'ل' | 'ف' | 'ك')
    {
        return norm_word(&norm[first.len_utf8()..]);
    }
    norm.to_owned()
}

/// The folded tokens of a text, their prefix-less forms, and every form a token can match as.
#[derive(Debug, Clone, Default)]
pub struct Folded {
    pub toks: Vec<String>,
    pub bares: Vec<String>,
    present: HashSet<String>,
}

impl Folded {
    #[must_use]
    pub fn new(text: &str) -> Self {
        let toks: Vec<String> = tokenize(text).into_iter().map(|t| t.norm).collect();
        let bares: Vec<String> = toks.iter().map(|t| bare(t)).collect();
        let present = toks.iter().chain(&bares).cloned().collect();
        Self { toks, bares, present }
    }

    /// The token indices where the consecutive words `w` start. A token also matches without its one-letter prefix.
    #[must_use]
    pub fn find(&self, w: &[String]) -> Vec<usize> {
        let mut at = Vec::new();
        // Nearly every keyword is absent from the text: one lookup says so.
        if w.is_empty() || !self.present.contains(&w[0]) {
            return at;
        }
        for i in 0..self.toks.len() {
            if i + w.len() > self.toks.len() {
                break;
            }
            if w.iter().enumerate().all(|(k, x)| self.toks[i + k] == *x || self.bares[i + k] == *x) {
                at.push(i);
            }
        }
        at
    }

    /// Whether the words appear at all.
    #[must_use]
    pub fn has(&self, w: &[String]) -> bool {
        !self.find(w).is_empty()
    }
}

/// One whole-word fix the dictionary made.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Fix {
    pub from: String,
    pub to: String,
}

/// The text with the fixes made, and the fixes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Corrected {
    pub text: String,
    pub fixes: Vec<Fix>,
}

/// The dictionary folded: only whole single words count, and a blank fix is no fix.
#[derive(Debug, Clone, Default)]
pub struct FoldedDict(HashMap<String, String>);

impl FoldedDict {
    #[must_use]
    pub fn new(dictionary: &BTreeMap<String, String>) -> Self {
        let mut m = HashMap::new();
        for (typo, fix) in dictionary {
            let key = tokenize(typo).into_iter().map(|t| t.norm).collect::<Vec<_>>().join(" ");
            let fix = js_trim(fix);
            if !key.is_empty() && !key.contains(' ') && !fix.is_empty() {
                m.insert(key, fix.to_owned());
            }
        }
        Self(m)
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

/// The fix in the case of the word it replaces: "Promt" → "Prompt", "PROMT" → "PROMPT".
fn in_case(word: &str, fix: &str) -> String {
    if utf16_len(word) > 1 && word == word.to_uppercase() && word != word.to_lowercase() {
        return fix.to_uppercase();
    }
    // The page reads `word[0]`, a UTF-16 unit: a letter outside the BMP is half a pair and has no case.
    let (Some(first), Some(fix_first)) = (word.chars().next(), fix.chars().next()) else { return fix.to_owned() };
    if first.len_utf16() == 1 && fix_first.len_utf16() == 1 {
        let f = first.to_string();
        if f != f.to_lowercase() && f == f.to_uppercase() {
            return fix_first.to_uppercase().collect::<String>() + &fix[fix_first.len_utf8()..];
        }
    }
    fix.to_owned()
}

/// Whole-token fixes from the dictionary, matched with the keyword folding. Everything between tokens is kept as typed.
#[must_use]
pub fn correct(text: &str, dict: &FoldedDict) -> Corrected {
    let mut fixes = Vec::new();
    if dict.is_empty() {
        return Corrected { text: text.to_owned(), fixes };
    }
    let mut out = String::with_capacity(text.len());
    let mut at = 0;
    for tok in tokenize(text) {
        let Some(fix) = dict.0.get(&tok.norm) else { continue };
        let word = &text[tok.bytes.0..tok.bytes.1];
        let to = in_case(word, fix);
        if to == word {
            continue;
        }
        out.push_str(&text[at..tok.bytes.0]);
        out.push_str(&to);
        at = tok.bytes.1;
        fixes.push(Fix { from: word.to_owned(), to });
    }
    out.push_str(&text[at..]);
    Corrected { text: out, fixes }
}
