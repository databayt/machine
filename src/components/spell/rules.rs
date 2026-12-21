//! The rules around the index: when a word is already fine (`known`) and what a fix is turned into (`american`).
//! Tuned against real prompt history; every table and threshold mirrors that tuning.

use std::{collections::HashSet, sync::OnceLock};

/// Words 30,001 to 82,765 of the `SymSpell` list, words only (see LICENSE.md): spelled right, never offered as a fix.
const MEMBERS: &str = include_str!("members.txt");
/// Technical terms (identifiers, product names, acronyms) that are right as typed.
const TECH: &str = include_str!("tech.txt");

/// Suffixes a known word may carry (`dashboards`, `rewinded`): the stem must be known and at least three letters.
const SUFFIXES: [&str; 11] = ["s", "es", "ed", "d", "ing", "ly", "er", "ers", "ment", "ness", "ful"];
/// (British, American) spelling pairs: the American form is returned, and a word whose American form is known is British.
const UK: [(&str, &str); 13] = [
    ("our", "or"),
    ("ise", "ize"),
    ("ised", "ized"),
    ("ising", "izing"),
    ("yse", "yze"),
    ("ogue", "og"),
    ("tre", "ter"),
    ("elled", "eled"),
    ("elling", "eling"),
    ("efact", "ifact"),
    ("ence", "ense"),
    ("lment", "llment"),
    ("lments", "llments"),
];
/// Words of four letters or fewer are fixed only through this map: too many valid short words sit one edit from another.
const SHORT: [(&str, &str); 14] = [
    ("teh", "the"),
    ("hte", "the"),
    ("adn", "and"),
    ("nad", "and"),
    ("taht", "that"),
    ("thsi", "this"),
    ("wiht", "with"),
    ("waht", "what"),
    ("yuo", "you"),
    ("jsut", "just"),
    ("cna", "can"),
    ("nto", "not"),
    ("fro", "for"),
    ("ot", "to"),
];
/// Prefixes that make a compound of a known word (`unmount`, `autoplay`).
const PREFIXES: [&str; 13] = ["un", "re", "pre", "multi", "sub", "non", "over", "under", "de", "mis", "co", "auto", "micro"];
/// Two-letter words allowed as a part of a two-word split (`fullname` is not one; `logout` is).
const SMALL: [&str; 7] = ["in", "on", "up", "out", "to", "at", "by"];

/// Everything that counts as a word: the index's 30k plus the members.
pub(super) struct Lexicon {
    members: HashSet<&'static str>,
    tech: HashSet<&'static str>,
}

static LEXICON: OnceLock<Lexicon> = OnceLock::new();

pub(super) fn lexicon() -> &'static Lexicon {
    LEXICON.get_or_init(|| Lexicon {
        members: MEMBERS.lines().map(str::trim).filter(|w| !w.is_empty()).collect(),
        tech: TECH.split_whitespace().collect(),
    })
}

/// The corrected spelling of a short typo (four letters or fewer), if the map has it.
pub(super) fn short_fix(lower: &str) -> Option<&'static str> {
    SHORT.iter().find(|(typo, _)| *typo == lower).map(|(_, fixed)| *fixed)
}

impl Lexicon {
    /// The words the top 30k leaves out.
    pub(super) fn members(&self) -> impl Iterator<Item = &'static str> {
        self.members.iter().copied()
    }

    /// `in_index` answers for the top-30k index, which owns those words.
    fn is_word(&self, w: &str, in_index: &dyn Fn(&str) -> bool) -> bool {
        in_index(w) || self.members.contains(w)
    }

    /// A British spelling whose American form is a word (`colour`: `color`).
    fn us_variant(&self, lw: &str, in_index: &dyn Fn(&str) -> bool) -> bool {
        UK.iter().any(|(uk, us)| {
            // Every start, overlapping ones too.
            (0..lw.len()).filter(|&i| lw[i..].starts_with(us)).any(|i| {
                let variant = format!("{}{}{}", &lw[..i], uk, &lw[i + us.len()..]);
                self.is_word(&variant, in_index)
            })
        })
    }

    /// A known word with a prefix, or two known words glued (`roadmap`).
    fn compound(&self, lw: &str, in_index: &dyn Fn(&str) -> bool) -> bool {
        for p in PREFIXES {
            if let Some(rest) = lw.strip_prefix(p)
                && rest.len() >= 3
                && self.is_word(rest, in_index)
            {
                return true;
            }
        }
        let part = |s: &str| (s.len() >= 3 || SMALL.contains(&s)) && self.is_word(s, in_index);
        (2..lw.len().saturating_sub(1)).any(|i| part(&lw[..i]) && part(&lw[i..]))
    }

    /// Whether the (lowercase, ASCII) word is right as typed: a word, a tech term, or one built from known parts.
    pub(super) fn known(&self, lw: &str, in_index: &dyn Fn(&str) -> bool) -> bool {
        if self.us_variant(lw, in_index) || self.compound(lw, in_index) {
            return true;
        }
        if self.is_word(lw, in_index) || self.tech.contains(lw) {
            return true;
        }
        for s in SUFFIXES {
            if let Some(stem) = lw.strip_suffix(s)
                && stem.len() >= 3
                && (self.is_word(stem, in_index) || self.is_word(&format!("{stem}e"), in_index) || self.tech.contains(stem))
            {
                return true;
            }
        }
        self.is_word(&format!("{lw}s"), in_index)
    }

    /// The American spelling of a fix, when the swapped form is a word (`catalogue` becomes `catalog`).
    pub(super) fn american(&self, w: &str, in_index: &dyn Fn(&str) -> bool) -> String {
        for (uk, us) in UK {
            if w.contains(uk) {
                let v = w.replace(uk, us);
                if self.is_word(&v, in_index) || self.tech.contains(v.as_str()) {
                    return v;
                }
            }
        }
        w.to_string()
    }
}
