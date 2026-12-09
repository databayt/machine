//! intent — real options for the next detail: repositories on this computer, the pages of one of them, a formula's
//! choices, a category's ready-made values, and the schools of the sales pipeline.
//!
//! Disk walks and the CRM are slow, so a keystroke never waits for them: [`Warm`] answers with what it has (even if old)
//! and refreshes behind it. A source that fails gives no options, never an error, and nothing here logs a text,
//! an option or a name.

use serde::Serialize;

use super::{fold::{cmp16, words_of}, read::Categories, slots::{Kind, Seen, Slot, options_of}};

pub use super::sources::{Sources, Warm, repo_names, routes_of, schools, walk_routes};

/// The most options one answer carries.
pub const MAX_OPTIONS: usize = 3;

/// One thing the person can pick.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Opt {
    /// The words the pick puts in the text, in the language of the text: they must still be there for it to count.
    pub value: String,
    pub label: String,
    /// The literal text to append ("in hogwarts", «في hogwarts», "for X", «لـ X», or the bare value of a choice).
    pub insert: String,
    /// How many UTF-16 units to take off the end of the text first: the half-typed word this option completes.
    pub replace: usize,
}

/// Words that already lead to a place or a name: the option's own "in" or "for" is left out after one of them.
const LEADS: [&str; 10] = ["in", "on", "at", "to", "for", "of", "في", "على", "الى", "ل"];

/// Whether a folded word is one of [`LEADS`].
pub(super) fn is_lead(norm: &str) -> bool {
    LEADS.iter().any(|l| words_of(l).first().is_some_and(|w| w == norm))
}

/// Whether the text is Arabic: any Arabic letter in it (the page's own test for the language of an ask).
#[must_use]
pub fn is_arabic(text: &str) -> bool {
    text.chars().any(|c| ('\u{600}'..='\u{6ff}').contains(&c))
}

/// A candidate before it is ranked: what it is called, and the words in each language.
struct Cand {
    value: String,
    insert: String,
    /// Where it sat in its source: the tie-break.
    order: usize,
}

/// The trailing word being typed, when the text does not end in a space: candidates that start with it come first.
fn partial(text: &str) -> Option<String> {
    let last = super::fold::tokenize(text).pop()?;
    (text[last.bytes.1..].is_empty() && last.norm.chars().count() >= 2).then_some(last.norm)
}

fn rank(cands: Vec<Cand>, typed: &str, seen: &Seen<'_>, max: usize) -> Vec<Opt> {
    let part = partial(typed);
    let toks = super::fold::tokenize(typed);
    let leads = |back: usize| toks.len().checked_sub(back).and_then(|i| toks.get(i)).is_some_and(|t| is_lead(&t.norm));
    let mut keep: Vec<(bool, Cand)> = cands
        .into_iter()
        .filter(|c| {
            let w = words_of(&c.value);
            !w.is_empty() && !seen.has(&w)
        })
        .map(|c| (part.as_ref().is_some_and(|p| words_of(&c.value).iter().any(|w| w.starts_with(p.as_str()))), c))
        .collect();
    // A stable sort on the prefix match: the order each source gave stays inside each group.
    keep.sort_by_key(|(starts, c)| (!*starts, c.order));
    let mut seen_values: Vec<String> = Vec::new();
    keep.into_iter()
        .filter(|(_, c)| {
            let dup = seen_values.contains(&c.value);
            seen_values.push(c.value.clone());
            !dup
        })
        .take(max)
        .map(|(starts, c)| {
            // "hog" is completed, not followed by "in hogwarts"; "a button in" gets the bare name.
            let back = if starts { 2 } else { 1 };
            let bare = leads(back);
            let replace = if starts { toks.last().map_or(0, |t| typed[t.bytes.0..].encode_utf16().count()) } else { 0 };
            // A ready answer that opens with the very word just typed ("on" then "on Facebook") does not repeat it.
            let repeats = bare && words_of(&c.value).first().is_some_and(|w| toks.len().checked_sub(back).is_some_and(|i| toks[i].norm == *w));
            let insert = match c.value.split_once(' ') {
                Some((_, rest)) if repeats => rest.to_owned(),
                _ if bare => c.value.clone(),
                _ => c.insert,
            };
            Opt { label: c.value.clone(), insert, value: c.value, replace }
        })
        .collect()
}

/// What the options are asked for: the slot, how it is read, and the text typed so far.
#[derive(Clone, Copy)]
pub struct Query<'a> {
    pub id: &'a str,
    pub slot: Option<&'a Slot>,
    pub kind: Kind,
    pub cats: &'a Categories,
    pub category: Option<&'a super::read::Category>,
    pub typed: &'a str,
    pub seen: &'a Seen<'a>,
}

/// Up to three options for a slot, filtered by what is typed (what is already there is not offered) and ranked by it
/// (the word being typed first). The same text always gives the same options in the same order.
#[must_use]
pub fn build(q: &Query<'_>, src: &Sources) -> Vec<Opt> {
    build_n(q, src, MAX_OPTIONS)
}

/// [`build`] with another limit: the questions of the chat take up to the Wizard's four, the typing hint three.
#[must_use]
pub fn build_n(q: &Query<'_>, src: &Sources, max: usize) -> Vec<Opt> {
    let Query { id, slot, kind, cats, category, typed, seen } = *q;
    let ar = is_arabic(typed);
    let prep = |v: &str| if ar { format!("في {v}") } else { format!("in {v}") };
    let cands: Vec<Cand> = match kind {
        Kind::Text => Vec::new(),
        Kind::Choice => slot
            .map(|s| {
                s.choices
                    .iter()
                    .enumerate()
                    .map(|(order, c)| {
                        let value = if ar { c.ar.clone().unwrap_or_else(|| c.en.clone()) } else { c.en.clone() };
                        Cand { insert: value.clone(), value, order }
                    })
                    .collect()
            })
            .unwrap_or_default(),
        Kind::List => options_of(id, category, cats)
            .map(|(en, arl)| {
                let list = if ar && !arl.is_empty() { arl } else { en };
                list.iter().enumerate().map(|(order, v)| Cand { value: v.clone(), insert: v.clone(), order }).collect()
            })
            .unwrap_or_default(),
        Kind::School => src.schools.iter().enumerate().map(|(order, n)| Cand { value: n.clone(), insert: if ar { format!("لـ {n}") } else { format!("for {n}") }, order }).collect(),
        Kind::Page => src.routes.iter().enumerate().map(|(order, r)| Cand { value: r.clone(), insert: prep(r), order }).collect(),
        Kind::Place => {
            // The pack's own repositories first, then the rest by name; the pages of the repository in play come
            // before them when there is one (they are the more specific answer).
            let mut names: Vec<&String> = src.repos.iter().filter(|r| src.repo.as_ref() != Some(*r)).collect();
            names.sort_by(|a, b| src.pack_repos.contains(b).cmp(&src.pack_repos.contains(a)).then_with(|| cmp16(a, b)));
            let routes = src.routes.iter().map(|r| (r, true));
            let repos = names.into_iter().map(|n| (n, false));
            let all: Vec<(&String, bool)> = if src.repo.is_some() { routes.chain(repos).collect() } else { repos.collect() };
            all.into_iter().enumerate().map(|(order, (v, _))| Cand { value: v.clone(), insert: prep(v), order }).collect()
        }
    };
    rank(cands, typed, seen, max)
}
