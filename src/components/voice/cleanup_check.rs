//! What of a model's cleanup may stand. The model is asked to fix speech-recognition errors only, and it does more: on 22 Dec
//! Haiku answered an Arabic order in English in one run of three, and Sonnet added a word nobody said. A check on the
//! length alone let both through. So each change is judged by itself: the good ones are kept, and for the others the words
//! the speech model heard stay. Pure.
//!
//! A change is kept when what is written SOUNDS like what was heard ([`sounds`]), in either script. It is refused when it
//! only adds or drops words, touches a name the lexicon knows, or changes a number or a "no". An answer that left the
//! speaker's language is refused whole.

use std::{collections::HashSet, ops::Range};

use crate::voice::{
    eval::normalise,
    lexicon_common::{Script, fold, script_of},
};

/// What was made of a model's answer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Checked {
    pub text: String,
    /// Changes kept, and changes refused.
    pub kept: usize,
    pub refused: usize,
}

/// The names nobody may change, folded with no spaces (`Lexicon::known`).
pub type Names = HashSet<String>;

/// Words that turn a sentence round: a change may neither add nor drop one.
const NO: &[&str] = &["not", "no", "never", "dont", "cant", "wont", "without", "لا", "لم", "لن", "ليس", "ما", "مش", "بدون", "غير"];
/// Sounds that are no words, which a cleanup may drop.
const FILLERS: &[&str] = &["um", "uh", "uhm", "erm", "hmm", "اه", "امم", "ممم"];

/// One written word: as it stands, and folded to be compared.
struct Word<'a> {
    raw: &'a str,
    key: String,
}

fn words(text: &str) -> Vec<Word<'_>> {
    text.split_whitespace().map(|raw| Word { raw, key: normalise(raw).split_whitespace().collect() }).collect()
}

/// The consonants of a word as classes shared by the two scripts (ب b p are one, ك ق k q c one), so "ديبلوي" and "deploy"
/// can be compared. Vowels, و ي ه ع ح and h are left out: speech models and people write them as they like.
fn sounds(word: &str) -> Vec<char> {
    let mut out: Vec<char> = Vec::new();
    for c in fold(word).chars() {
        let class = match c {
            'b' | 'p' | 'ب' | 'پ' => 'b',
            'f' | 'v' | 'ف' | 'ڤ' => 'f',
            't' | 'd' | 'ت' | 'د' | 'ط' | 'ض' => 't',
            's' | 'z' | 'x' | 'ث' | 'س' | 'ز' | 'ص' | 'ذ' | 'ظ' | 'ش' => 's',
            'j' | 'g' | 'ج' | 'غ' | 'خ' => 'g',
            'k' | 'q' | 'c' | 'ك' | 'ق' => 'k',
            'l' | 'ل' => 'l',
            'm' | 'م' => 'm',
            'n' | 'ن' => 'n',
            'r' | 'ر' => 'r',
            d if d.is_ascii_digit() => d,
            _ => continue,
        };
        // A doubled letter is one sound.
        if out.last() != Some(&class) {
            out.push(class);
        }
    }
    out
}

/// Edit distance between two runs.
fn distance<T: PartialEq>(a: &[T], b: &[T]) -> usize {
    table(a, b)[a.len()][b.len()]
}

fn table<T: PartialEq>(a: &[T], b: &[T]) -> Vec<Vec<usize>> {
    let mut t = vec![vec![0; b.len() + 1]; a.len() + 1];
    for i in 0..=a.len() {
        for j in 0..=b.len() {
            t[i][j] = match (i, j) {
                (0, _) => j,
                (_, 0) => i,
                _ => (t[i - 1][j - 1] + usize::from(a[i - 1] != b[j - 1])).min(t[i - 1][j] + 1).min(t[i][j - 1] + 1),
            };
        }
    }
    t
}

type Hunk = (Range<usize>, Range<usize>);

/// The two texts side by side: `(heard, written)` ranges, equal words one by one and each run of changed words together.
fn hunks(heard: &[&str], written: &[&str]) -> Vec<Hunk> {
    let cost = table(heard, written);
    let (mut at, mut to) = (heard.len(), written.len());
    let mut steps = Vec::new(); // backwards: (heard taken, written taken, equal)
    while at > 0 || to > 0 {
        let both = at > 0 && to > 0;
        let step = if both && heard[at - 1] == written[to - 1] && cost[at][to] == cost[at - 1][to - 1] {
            (1, 1, true)
        } else if both && cost[at][to] == cost[at - 1][to - 1] + 1 {
            (1, 1, false)
        } else if at > 0 && cost[at][to] == cost[at - 1][to] + 1 {
            (1, 0, false)
        } else {
            (0, 1, false)
        };
        (at, to) = (at - step.0, to - step.1);
        steps.push(step);
    }
    let mut out: Vec<Hunk> = Vec::new();
    let mut open = false;
    for (took, wrote, equal) in steps.into_iter().rev() {
        match out.last_mut() {
            Some((h, w)) if open && !equal => (h.end, w.end) = (h.end + took, w.end + wrote),
            _ => out.push((at..at + took, to..to + wrote)),
        }
        (at, to, open) = (at + took, to + wrote, !equal);
    }
    out
}

/// Which heard words are part of a name the lexicon knows (one to three words).
fn named(heard: &[Word<'_>], names: &Names) -> Vec<bool> {
    let mut out = vec![false; heard.len()];
    for n in 1..=3 {
        for (i, run) in heard.windows(n).enumerate() {
            let key: String = run.iter().map(|w| w.key.as_str()).collect();
            if names.contains(&key) {
                out[i..i + n].fill(true);
            }
        }
    }
    out
}

fn count(words: &[Word<'_>], script: Script) -> usize {
    words.iter().filter(|w| w.key.chars().any(|c| script_of(c) == Some(script))).count()
}

/// Whether the answer left the speaker's language: a script that carried the text (three words or more) lost over half of them.
fn left_the_language(heard: &[Word<'_>], written: &[Word<'_>]) -> bool {
    [Script::Arabic, Script::Latin].into_iter().any(|s| {
        let was = count(heard, s);
        was >= 3 && count(written, s) * 2 < was
    })
}

fn join(ws: &[Word<'_>]) -> String {
    ws.iter().map(|w| w.key.as_str()).collect()
}

/// Whether what is written may stand for what was heard. `beside` are the words around the change.
fn stands(heard: &[Word<'_>], written: &[Word<'_>], beside: [Option<&str>; 2]) -> bool {
    let digits = |ws: &[Word<'_>]| ws.iter().flat_map(|w| w.key.chars()).filter(char::is_ascii_digit).collect::<String>();
    let nos = |ws: &[Word<'_>]| ws.iter().filter(|w| NO.contains(&w.key.as_str())).count();
    if digits(heard) != digits(written) || nos(heard) != nos(written) {
        return false;
    }
    if written.is_empty() {
        // Only a sound that is no word, or a word said twice, may go.
        return heard.iter().all(|w| w.key.is_empty() || FILLERS.contains(&w.key.as_str()) || beside.contains(&Some(w.key.as_str())));
    }
    let (a, b) = (sounds(&join(heard)), sounds(&join(written)));
    let longest = a.len().max(b.len());
    // Sounds more alike than not. A word of vowels alone has nothing to compare.
    !a.is_empty() && !b.is_empty() && distance(&a, &b) * 2 < longest
}

/// The model's answer with only the changes that may stand; `None` when it left the speaker's language or says nothing.
#[must_use]
#[allow(clippy::implicit_hasher)] // one set, built in one place
pub fn check(heard: &str, answer: &str, names: &Names) -> Option<Checked> {
    let (h, w) = (words(heard), words(answer));
    if h.is_empty() || w.is_empty() || left_the_language(&h, &w) {
        return None;
    }
    let fixed = named(&h, names);
    let keys = |ws: &[Word<'_>]| ws.iter().map(|x| x.key.clone()).collect::<Vec<_>>();
    let (hk, wk) = (keys(&h), keys(&w));
    let (hr, wr): (Vec<&str>, Vec<&str>) = (hk.iter().map(String::as_str).collect(), wk.iter().map(String::as_str).collect());
    let mut out: Vec<&str> = Vec::new();
    let (mut kept, mut refused) = (0, 0);
    for (a, b) in hunks(&hr, &wr) {
        let same = hr[a.clone()] == wr[b.clone()];
        let beside = [a.start.checked_sub(1).map(|i| hr[i]), hr.get(a.end).copied()];
        // The same letters split another way ("hog warts") are the same name.
        let split = join(&h[a.clone()]) == join(&w[b.clone()]);
        let good = same || split || (!fixed[a.clone()].contains(&true) && stands(&h[a.clone()], &w[b.clone()], beside));
        kept += usize::from(good && !same);
        refused += usize::from(!good);
        out.extend(if good { w[b].iter() } else { h[a].iter() }.map(|x| x.raw));
    }
    Some(Checked { text: out.join(" "), kept, refused })
}

#[cfg(test)]
#[path = "cleanup_check_test.rs"]
mod tests;
