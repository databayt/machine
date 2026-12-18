//! Puts the names back where the speech model wrote something close: "data bait" → databayt, "Hog warts" → hogwarts, a
//! client's name that came out one letter off. Whisper takes the names as hotwords but still misses some (2 of 4 on base,
//! 1 of 4 on small, machine#202). Pure over a [`Lexicon`] (`lexicon.rs`): `namefix_test.rs`.
//!
//! Conservative on purpose. Whole words only; everything between the words, spacing and punctuation, is kept.
//! * A word the lexicon already knows (a name, or a form kun lists for one) is never touched, and case alone is never
//!   changed: the speaker's capital stays.
//! * A short name (under 6 letters, a person's or a client's under 7) is fixed only from a known mishearing, because "can",
//!   "soak" and "coon" are words too.
//! * A longer one is also matched within one edit and the same first letter, as one word or two or three neighbours joined,
//!   never when the heard word is an ordinary English word or itself a known name. Two edits would turn "database" into databayt.
//! * Arabic: only exact known mishearings, and one edit for names of 6+ letters whose stem is not an everyday word. مكان,
//!   سوق, شفاء, كن and their prefixed forms (و ف ب ل ال) are everyday words, so they are never matched by distance.
//! * A fixed text fixes to itself: running it again changes nothing.

use std::sync::{
    Arc, LazyLock, RwLock,
    atomic::{AtomicBool, Ordering},
};

use super::{
    lexicon::Lexicon,
    lexicon_common::{Script, fold, is_common, is_everyday_ar, script_of, within_one},
};

static ENABLED: AtomicBool = AtomicBool::new(true);
static ACTIVE: LazyLock<RwLock<Arc<Lexicon>>> = LazyLock::new(|| RwLock::new(Arc::new(Lexicon::builtin())));

/// Turns the correction off or on for the whole process (the eval's `--name-fix`). The app never turns it off.
pub(super) fn set_enabled(on: bool) {
    ENABLED.store(on, Ordering::Release);
}

#[must_use]
pub(super) fn enabled() -> bool {
    ENABLED.load(Ordering::Acquire)
}

/// The lexicon the last session started with, for the places that have no session at hand.
pub(super) fn install(lex: Arc<Lexicon>) {
    if let Ok(mut slot) = ACTIVE.write() {
        *slot = lex;
    }
}

#[must_use]
pub(super) fn active() -> Arc<Lexicon> {
    ACTIVE.read().map(|l| Arc::clone(&l)).unwrap_or_default()
}

/// The text with near-miss names replaced, from the lexicon of the session in use; unchanged while the correction is off.
#[must_use]
pub(super) fn fix(text: &str) -> String {
    if enabled() { fix_with(text, &active()) } else { text.to_owned() }
}

/// One token: a run of letters of one script, or anything else.
fn tokens(text: &str) -> Vec<(Option<Script>, &str)> {
    let mut out: Vec<(Option<Script>, &str)> = Vec::new();
    let mut start = 0;
    let mut cur: Option<Option<Script>> = None;
    for (i, c) in text.char_indices() {
        let s = script_of(c);
        match cur {
            Some(was) if was == s => {}
            Some(was) => {
                out.push((was, &text[start..i]));
                start = i;
                cur = Some(s);
            }
            None => cur = Some(s),
        }
    }
    if let Some(was) = cur {
        out.push((was, &text[start..]));
    }
    out
}

enum Found {
    /// The span is already right.
    Keep,
    Text(String),
}

/// "codebases": the name and an s is the person's plural, not a miss.
fn is_plural(name: &[char], heard: &[char]) -> bool {
    heard.strip_prefix(name) == Some(&['s'])
}

/// What `words` (1 to 3 neighbours of one script, a space between) should become.
fn look(words: &[&str], script: Script, lex: &Lexicon) -> Option<Found> {
    let k = words.len();
    let folded: Vec<String> = words.iter().map(|w| fold(w)).collect();
    if let Some(w) = lex.heard.get(&folded.join(" ")) {
        return Some(Found::Text(w.clone()));
    }
    let joined: String = folded.concat();
    let letters: Vec<char> = joined.chars().collect();
    let original = words.join(" ");
    for c in lex.cands.iter().filter(|c| c.script == script) {
        if c.key == letters {
            if k == 1 || !c.joins || original.to_lowercase() == c.out.to_lowercase() {
                return Some(Found::Keep);
            }
            return Some(Found::Text(c.out.clone()));
        }
    }
    if k == 1 && lex.known.contains(&joined) {
        return Some(Found::Keep);
    }
    if k > 2 || lex.known.contains(&joined) {
        return None;
    }
    let (floor, ordinary) = match script {
        Script::Latin => (6, k == 1 && is_common(&joined)),
        Script::Arabic => (5, is_everyday_ar(&joined)),
    };
    if letters.len() < floor || ordinary {
        return None;
    }
    lex.cands
        .iter()
        .filter(|c| c.script == script && c.near && c.key.first() == letters.first() && within_one(&c.key, &letters) && !is_plural(&c.key, &letters))
        .map(|c| Found::Text(c.out.clone()))
        .next()
}

/// The text with near-miss names replaced by the lexicon's. Everything else is unchanged.
#[must_use]
pub(super) fn fix_with(text: &str, lex: &Lexicon) -> String {
    let toks = tokens(text);
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < toks.len() {
        let (script, tok) = toks[i];
        let Some(script) = script else {
            out.push_str(tok);
            i += 1;
            continue;
        };
        // The longest run of words first: "hog warts", "data bait".
        let mut done = false;
        for k in (1..=3).rev() {
            let at = |j: usize| toks.get(i + j);
            let span_ok = (0..k).all(|j| at(2 * j).is_some_and(|t| t.0 == Some(script)) && (j + 1 == k || at(2 * j + 1).is_some_and(|t| t.1 == " ")));
            if !span_ok {
                continue;
            }
            let words: Vec<&str> = (0..k).map(|j| toks[i + 2 * j].1).collect();
            match look(&words, script, lex) {
                Some(Found::Keep) => out.push_str(&words.join(" ")),
                Some(Found::Text(t)) => out.push_str(&t),
                None => continue,
            }
            i += 2 * k - 1;
            done = true;
            break;
        }
        if !done {
            out.push_str(tok);
            i += 1;
        }
    }
    out
}

#[cfg(test)]
#[path = "namefix_test.rs"]
pub(super) mod tests;
