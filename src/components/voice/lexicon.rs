//! One vocabulary for the four roads where speech becomes text (dictation, live conversation, the chat's cleanup, meeting
//! transcripts): the names kun lists (`words.json`, `lexicon_cache.rs`), the built-in product names, and the corrections
//! the person taught (`dictionary` in `gate-vocab.json`, less what they removed in Settings, `lexicon_pairs.rs`).
//! `namefix.rs` reads it to correct text, `hotwords.rs` to build whisper's prompt. Built once per session and held.
//!
//! Admission of a taught pair. The file holds every pair seen twice in the composer: on this computer 1,777, nearly all typing
//! slips and one ordinary word for another, which a speech model never writes. Only a pair about a name is used: its written
//! side is a known name (any script). Arabic pairs are exact, folded as the gate folds them, and never a distance match. A pair
//! whose heard side is itself a name, or whose written side the fixer would change again, is dropped, so a second pass changes nothing.

use std::collections::{BTreeMap, HashMap, HashSet};

use super::{
    lexicon_common::{Script, fold, is_common, is_everyday_ar, script_of},
    namefix,
};

/// What a name is, as kun says it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Product,
    Person,
    Client,
    Repo,
    Department,
    Other,
}

impl Kind {
    #[must_use]
    pub fn parse(s: &str) -> Self {
        match s.trim().to_lowercase().as_str() {
            "product" => Self::Product,
            "person" => Self::Person,
            "client" => Self::Client,
            "repo" => Self::Repo,
            "department" => Self::Department,
            _ => Self::Other,
        }
    }

    /// The fewest letters a name needs before a near miss is matched: a person's or a client's is a word anyone may say.
    fn min_letters(self) -> usize {
        if matches!(self, Self::Person | Self::Client) { 7 } else { 6 }
    }
}

/// One name, in kun's priority order. `also` are other forms it is known by: they are kept as they are, never rewritten
/// and never a target.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Name {
    pub w: String,
    pub kind: Kind,
    pub also: Vec<String>,
}

/// A taught pair: what the model wrote, and what the person wanted.
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Pair {
    pub heard: String,
    pub written: String,
}

/// A name the fixer can match.
#[derive(Debug, Clone)]
pub(super) struct Cand {
    /// Folded letters, no spaces.
    pub key: Vec<char>,
    /// The spelling it is written with.
    pub out: String,
    pub script: Script,
    /// Long enough for a spaced or joined spelling to be taken for it.
    pub joins: bool,
    /// And allowed one edit.
    pub near: bool,
}

#[derive(Debug, Clone, Default)]
pub struct Lexicon {
    pub names: Vec<Name>,
    /// Folded mishearing (words joined by one space) to what is written.
    pub(super) heard: HashMap<String, String>,
    /// Folded keys of every name and every `also`, no spaces.
    pub(super) known: HashSet<String>,
    pub(super) cands: Vec<Cand>,
    /// The taught pairs in use.
    pub learned: Vec<Pair>,
}

/// Known mishearings, lower case, each to its name.
const HEARD: &[(&str, &str)] = &[
    ("data bait", "databayt"),
    ("data bite", "databayt"),
    ("data byte", "databayt"),
    ("databite", "databayt"),
    ("databyte", "databayt"),
    ("databait", "databayt"),
    ("hog warts", "hogwarts"),
    ("hogwards", "hogwarts"),
    ("bal qalam", "balqalam"),
    ("bil qalam", "balqalam"),
    ("balkalam", "balqalam"),
    ("m can", "mkan"),
    ("mcan", "mkan"),
    ("mekan", "mkan"),
    ("mecan", "mkan"),
    ("souk", "souq"),
    ("shiffa", "shifa"),
    ("koon", "kun"),
    // No Arabic word is spelled so ("with the pens" is بالأقلام): the one wrong form whisper keeps writing.
    ("بالقلام", "بالقلم"),
];

const BUILTIN: &[(&str, Kind)] = &[
    ("hogwarts", Kind::Product),
    ("mkan", Kind::Product),
    ("balqalam", Kind::Product),
    ("بالقلم", Kind::Product),
    ("kun", Kind::Product),
    ("souq", Kind::Product),
    ("shifa", Kind::Product),
    ("databayt", Kind::Product),
    ("codebase", Kind::Repo),
    ("shadcn", Kind::Repo),
];

/// A name made of letters of one script and spaces: the only kind that can be matched.
fn script_of_name(w: &str) -> Option<Script> {
    let mut found = None;
    for c in w.chars().filter(|c| *c != ' ') {
        let s = script_of(c)?;
        if found.is_some_and(|f| f != s) {
            return None;
        }
        found = Some(s);
    }
    found
}

/// How a name is written: a product is lower case when kun gives it as one capitalised word ("Hogwarts"), as it always was.
fn written(n: &Name) -> String {
    let mut cs = n.w.chars();
    let capitalised = cs.next().is_some_and(char::is_uppercase) && cs.all(|c| c.is_lowercase() || c == ' ');
    if n.kind == Kind::Product && capitalised { n.w.to_lowercase() } else { n.w.clone() }
}

fn nospace(s: &str) -> String {
    fold(s).chars().filter(|c| *c != ' ').collect()
}

impl Lexicon {
    /// The built-in names and mishearings alone.
    #[must_use]
    pub fn builtin() -> Self {
        Self::build(Vec::new(), &BTreeMap::new(), &HashSet::new())
    }

    /// Kun's names (priority order) first, then the built-in ones; the taught `dictionary` less what was `removed`.
    #[must_use]
    pub fn build(words: Vec<Name>, dictionary: &BTreeMap<String, String>, removed: &HashSet<Pair>) -> Self {
        let mut lex = Self::default();
        let builtin = BUILTIN.iter().map(|(w, kind)| Name { w: (*w).to_owned(), kind: *kind, also: Vec::new() });
        for n in words.into_iter().chain(builtin) {
            if lex.known.insert(nospace(&n.w)) {
                lex.known.extend(n.also.iter().map(|a| nospace(a)));
                lex.add_cand(&n);
                lex.names.push(n);
            }
        }
        for (h, w) in HEARD {
            lex.heard.insert((*h).to_owned(), (*w).to_owned());
        }
        lex.teach(dictionary, removed);
        lex
    }

    fn add_cand(&mut self, n: &Name) {
        let Some(script) = script_of_name(&n.w) else { return };
        let key: Vec<char> = nospace(&n.w).chars().collect();
        let long = key.len() >= n.kind.min_letters();
        let ordinary = match script {
            Script::Latin => is_common(&n.w) || key.len() < 3,
            Script::Arabic => is_everyday_ar(&n.w),
        };
        // One letter is all that parts some schools ("مدارس الوادي", "مدارس الوافي"): a client of several words is never a near miss.
        let several = n.kind == Kind::Client && n.w.contains(' ');
        let near = long && !ordinary && !several && !matches!(n.kind, Kind::Department | Kind::Other);
        self.cands.push(Cand { key, out: written(n), script, joins: long && !ordinary, near });
    }

    fn teach(&mut self, dictionary: &BTreeMap<String, String>, removed: &HashSet<Pair>) {
        let mut pairs: Vec<Pair> = dictionary
            .iter()
            .map(|(h, w)| Pair { heard: h.clone(), written: w.clone() })
            .filter(|p| !removed.contains(p) && self.admits(p))
            .collect();
        pairs.retain(|p| namefix::fix_with(&p.written, self) == p.written);
        for p in &pairs {
            self.heard.entry(fold(&p.heard)).or_insert_with(|| p.written.clone());
        }
        pairs.sort();
        self.learned = pairs;
    }

    fn admits(&self, p: &Pair) -> bool {
        let (h, w) = (fold(&p.heard), fold(&p.written));
        let words = |s: &str| s.split_whitespace().count();
        if h.is_empty() || w.is_empty() || h == w || words(&h) != 1 || words(&w) > 3 || p.heard.chars().count() > 40 || p.written.chars().count() > 60 {
            return false;
        }
        if self.known.contains(&h) || self.heard.contains_key(&h) {
            return false;
        }
        // "video" is a department and a word: a pair that ends in an ordinary word is a typing slip, not a name.
        let key = nospace(&w);
        self.known.contains(&key) && (!is_common(&w) || self.names.iter().any(|n| n.kind == Kind::Product && nospace(&n.w) == key))
    }

    /// `words` without the names of people and clients: what may go to a worker on another computer.
    #[must_use]
    pub fn shareable(&self, words: &[String]) -> Vec<String> {
        let private: HashSet<String> = self.of_kinds(&[Kind::Person, Kind::Client]).map(fold).collect();
        words.iter().filter(|w| !private.contains(&fold(w))).cloned().collect()
    }

    /// The names of these kinds, in priority order.
    pub fn of_kinds<'a>(&'a self, kinds: &'a [Kind]) -> impl Iterator<Item = &'a str> {
        self.names.iter().filter(|n| kinds.contains(&n.kind)).map(|n| n.w.as_str())
    }
}

#[cfg(test)]
#[path = "lexicon_test.rs"]
mod tests;
