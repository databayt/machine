//! What the speech roads must never rewrite, and how a word is folded to be compared. Pure.
//!
//! "Ordinary" English is the 8,000 commonest words (`common-words.txt`, taken from the spell feature's frequency list, one
//! word a line: a copy, so voice does not depend on the other feature's file). Ordinary Arabic has no list: a few stems that
//! are the names' own everyday forms are named here, and an Arabic word is otherwise only ever matched exactly.

use std::{collections::HashSet, sync::LazyLock};

static COMMON: LazyLock<HashSet<&'static str>> = LazyLock::new(|| include_str!("common-words.txt").lines().collect());

/// Arabic stems that are everyday words and also look like product names: never matched by distance, never a target of one.
const EVERYDAY_AR: &[&str] = &["مكان", "سوق", "شفاء", "شفا", "كن", "قلم"];
/// What may stand in front of an Arabic word: و ف ب ل ك and the article.
const PREFIXES: &[&str] = &["ال", "و", "ف", "ب", "ل", "ك"];

/// An ordinary English word (any case).
#[must_use]
pub fn is_common(word: &str) -> bool {
    COMMON.contains(word.to_lowercase().as_str())
}

fn is_mark(c: char) -> bool {
    matches!(c, '\u{064B}'..='\u{065F}' | '\u{0670}' | '\u{0640}')
}

/// The word folded as the gate's own matcher folds it: lower case, no diacritics or tatweel, the alef forms joined, ة as ه, ى as ي.
#[must_use]
pub fn fold(word: &str) -> String {
    word.chars()
        .filter(|c| !is_mark(*c))
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'أ' | 'إ' | 'آ' => 'ا',
            'ة' => 'ه',
            'ى' => 'ي',
            c => c,
        })
        .collect()
}

/// The word with every everyday prefix taken off, repeatedly, as long as three letters stay.
fn stem(folded: &str) -> String {
    let mut s = folded.to_owned();
    'again: loop {
        for p in PREFIXES {
            if let Some(rest) = s.strip_prefix(p).filter(|r| r.chars().count() >= 3) {
                s = rest.to_owned();
                continue 'again;
            }
        }
        return s;
    }
}

/// Whether an Arabic word is one of the everyday words (or one of their prefixed forms) that must only ever match exactly.
#[must_use]
pub fn is_everyday_ar(word: &str) -> bool {
    let f = fold(word);
    let (stem, bare) = (stem(&f), f.as_str());
    EVERYDAY_AR.iter().map(|w| fold(w)).any(|w| w == stem || w == bare)
}

/// The script a letter belongs to; anything that is not a letter is `None`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Script {
    Latin,
    Arabic,
}

#[must_use]
pub fn script_of(c: char) -> Option<Script> {
    if c.is_ascii_alphabetic() {
        Some(Script::Latin)
    } else if matches!(c, '\u{0621}'..='\u{064A}' | '\u{0671}'..='\u{06D3}') || is_mark(c) {
        Some(Script::Arabic)
    } else {
        None
    }
}

/// Whether `a` and `b` are at most one insertion, deletion or substitution apart.
#[must_use]
pub fn within_one(a: &[char], b: &[char]) -> bool {
    let (long, short) = if a.len() >= b.len() { (a, b) } else { (b, a) };
    if long.len() - short.len() > 1 {
        return false;
    }
    let lead = long.iter().zip(short).take_while(|(x, y)| x == y).count();
    if lead == short.len() {
        return true;
    }
    if long.len() == short.len() {
        return long[lead + 1..] == short[lead + 1..];
    }
    long[lead + 1..] == short[lead..]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chars(s: &str) -> Vec<char> {
        s.chars().collect()
    }

    #[test]
    fn ordinary_words_are_known() {
        for w in ["the", "School", "database", "block"] {
            assert!(is_common(w), "{w}");
        }
        for w in ["hogwarts", "zzyzx", "databayt"] {
            assert!(!is_common(w), "{w}");
        }
    }

    #[test]
    fn the_four_and_their_prefixed_forms_are_everyday() {
        for w in ["مكان", "سوق", "شفاء", "كن", "بمكان", "والسوق", "السوق", "للشفاء", "بالقلم", "المكان"] {
            assert!(is_everyday_ar(w), "{w}");
        }
        assert!(!is_everyday_ar("هوجورتس"));
    }

    #[test]
    fn distance_one_is_exact_about_it() {
        assert!(within_one(&chars("hogwarts"), &chars("hogwartz")));
        assert!(within_one(&chars("hogwarts"), &chars("hogwart")));
        assert!(within_one(&chars("hogwarts"), &chars("hogwwarts")));
        assert!(within_one(&chars("same"), &chars("same")));
        assert!(!within_one(&chars("database"), &chars("databayt")));
        assert!(!within_one(&chars("abcdef"), &chars("abcd")));
        assert!(!within_one(&chars("abcdef"), &chars("abxdyf")));
    }

    #[test]
    fn folding_joins_the_spellings() {
        assert_eq!(fold("إِسلام"), fold("اسلام"));
        assert_eq!(fold("مدرسة"), fold("مدرسه"));
        assert_eq!(fold("Hogwarts"), "hogwarts");
    }
}
