//! The corrector: a symmetric-delete index (`SymSpell`) over the top 30k words, and the rules that decide when a candidate is
//! sure enough (the word lists and tables around it are in `rules.rs`).

use std::{
    collections::{HashMap, HashSet},
    sync::OnceLock,
};

use super::rules::{lexicon, short_fix};

/// `word count` per line, most frequent first (see LICENSE.md).
const WORDS: &str = include_str!("words.txt");
/// The most edits a candidate may be away.
const MAX_EDIT: usize = 2;
/// Deletes are made from the first letters only (`SymSpell`'s prefix length); the real distance is checked on whole words.
const PREFIX: usize = 7;
/// A candidate must be this many times as frequent as the runner-up at the same distance.
const DOMINANCE: u64 = 5;
/// Two edits are only trusted on a word this long.
const MIN_LEN_TWO_EDITS: usize = 6;
const MIN_LEN: usize = 3;
/// Words this short (or shorter) are fixed only through the SHORT map.
const SHORT_MAX: usize = 4;

/// A dictionary word and its frequency.
type Scored = (&'static str, u64);

struct Index {
    words: Vec<Scored>,
    by_word: HashMap<&'static str, u32>,
    /// (hash of a delete, word id), sorted.
    deletes: Vec<(u64, u32)>,
}

static INDEX: OnceLock<Index> = OnceLock::new();

fn index() -> &'static Index {
    INDEX.get_or_init(build)
}

/// How many words the index holds (builds it on first use).
#[cfg(test)]
pub(super) fn index_size() -> usize {
    index().words.len()
}

/// Builds the index now (the plugin does it on a thread at start).
pub(super) fn warm() {
    let _ = index();
}

fn fnv(bytes: &[u8]) -> u64 {
    bytes
        .iter()
        .fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3))
}

/// Hashes of the word's prefix and every delete of it up to [`MAX_EDIT`] letters.
fn delete_hashes(word: &[u8]) -> Vec<u64> {
    let start = word[..word.len().min(PREFIX)].to_vec();
    let mut seen: HashSet<Vec<u8>> = HashSet::new();
    seen.insert(start.clone());
    let mut frontier = vec![start];
    for _ in 0..MAX_EDIT {
        let mut next = Vec::new();
        for s in &frontier {
            if s.len() <= 1 {
                continue;
            }
            for i in 0..s.len() {
                let mut d = s.clone();
                d.remove(i);
                if seen.insert(d.clone()) {
                    next.push(d);
                }
            }
        }
        frontier = next;
    }
    seen.iter().map(|s| fnv(s)).collect()
}

fn build() -> Index {
    let mut words = Vec::new();
    for line in WORDS.lines() {
        let mut it = line.split(' ');
        let (Some(w), Some(c)) = (it.next(), it.next()) else { continue };
        if w.len() < 2 || !w.bytes().all(|b| b.is_ascii_lowercase()) {
            continue;
        }
        if let Ok(c) = c.parse::<u64>() {
            words.push((w, c));
        }
    }
    let by_word = words.iter().enumerate().map(|(i, (w, _))| (*w, u32::try_from(i).unwrap_or(u32::MAX))).collect();
    let mut deletes = Vec::with_capacity(words.len() * 24);
    for (id, (w, _)) in words.iter().enumerate() {
        let id = u32::try_from(id).unwrap_or(u32::MAX);
        deletes.extend(delete_hashes(w.as_bytes()).into_iter().map(|h| (h, id)));
    }
    deletes.sort_unstable();
    deletes.dedup();
    Index { words, by_word, deletes }
}

/// Damerau-Levenshtein distance (substitution, insertion, deletion, adjacent swap; a swapped letter may be edited again, so
/// two steps reach what two single-edit steps reach), at most `limit`, else `None`.
fn distance(from: &[u8], to: &[u8], limit: usize) -> Option<usize> {
    if from.len().abs_diff(to.len()) > limit {
        return None;
    }
    let (n, m) = (from.len(), to.len());
    let width = m + 2;
    let infinity = n + m;
    // Row `i + 1`, column `j + 1` holds the distance between the first `i` and the first `j` letters.
    let mut grid = vec![0usize; (n + 2) * width];
    grid[0] = infinity;
    for i in 0..=n {
        grid[(i + 1) * width] = infinity;
        grid[(i + 1) * width + 1] = i;
    }
    for j in 0..=m {
        grid[j + 1] = infinity;
        grid[width + j + 1] = j;
    }
    let mut last_row = [0usize; 256];
    for i in 1..=n {
        let mut last_col = 0;
        for j in 1..=m {
            let (row_hit, col_hit) = (last_row[usize::from(to[j - 1])], last_col);
            let cost = if from[i - 1] == to[j - 1] {
                last_col = j;
                0
            } else {
                1
            };
            let swap = grid[row_hit * width + col_hit] + (i - row_hit - 1) + 1 + (j - col_hit - 1);
            grid[(i + 1) * width + j + 1] = (grid[i * width + j] + cost)
                .min(grid[(i + 1) * width + j] + 1)
                .min(grid[i * width + j + 1] + 1)
                .min(swap);
        }
        last_row[usize::from(from[i - 1])] = i;
    }
    let last = grid[(n + 1) * width + m + 1];
    (last <= limit).then_some(last)
}

/// Every dictionary word within [`MAX_EDIT`] of `word` (lowercase ASCII): `(id, distance)`.
fn candidates(ix: &Index, word: &str) -> Vec<(u32, usize)> {
    let mut ids: Vec<u32> = Vec::new();
    for h in delete_hashes(word.as_bytes()) {
        let from = ix.deletes.partition_point(|(k, _)| *k < h);
        ids.extend(ix.deletes[from..].iter().take_while(|(k, _)| *k == h).map(|(_, id)| *id));
    }
    ids.sort_unstable();
    ids.dedup();
    ids.into_iter()
        .filter_map(|id| {
            let w = ix.words.get(id as usize)?.0;
            distance(word.as_bytes(), w.as_bytes(), MAX_EDIT).map(|d| (id, d))
        })
        .collect()
}

/// Two words with the same letters that differ in exactly two places: a swap of neighbouring letters (`teh`, `the`).
fn is_swap(candidate: &str, word: &str) -> bool {
    let (a, b) = (candidate.as_bytes(), word.as_bytes());
    if a.len() != b.len() || a.iter().zip(b).filter(|(x, y)| x != y).count() != 2 {
        return false;
    }
    let (mut sa, mut sb) = (a.to_vec(), b.to_vec());
    sa.sort_unstable();
    sb.sort_unstable();
    sa == sb
}

/// The fix for `word`, in the case of its first letter, or `None`. A fix is returned only when the word is at least three
/// letters, alphabetic, not known (a word, a tech term, a compound, a suffixed or American form of one), and not ALL CAPS or
/// mixed case. Four letters or fewer go through the SHORT map only. Otherwise the candidate is one edit away (two when the word
/// has six letters or more and is not capitalised; then it shares the first letter), unless a two-edit word is nearly as
/// common as the best one-edit word. A swap of neighbouring letters wins; else the candidates closest in length are kept and
/// the best must be five times as frequent as the runner-up. The result is turned American.
#[must_use]
pub fn fix(word: &str) -> Option<String> {
    if word.len() < MIN_LEN || !word.bytes().all(|b| b.is_ascii_alphabetic()) {
        return None;
    }
    let capital = word.as_bytes()[0].is_ascii_uppercase();
    if word[1..].bytes().any(|b| b.is_ascii_uppercase()) {
        return None; // ALL CAPS (API) or mixed case (iPhone, GitHub): a name or an acronym
    }
    let lower = word.to_ascii_lowercase();
    let ix = index();
    if lexicon().known(&lower, &|w| ix.by_word.contains_key(w)) {
        return None;
    }
    let chosen = if lower.len() <= SHORT_MAX { short_fix(&lower)?.to_string() } else { choose(ix, &lower, capital)? };
    Some(if capital {
        let mut c = chosen.chars();
        c.next().map(|f| f.to_ascii_uppercase().to_string() + c.as_str())?
    } else {
        chosen
    })
}

/// Whether `word` is an ordinary English word as typed. Only the bundled lists answer: no compounds or endings are guessed.
#[must_use]
pub fn is_real(word: &str) -> bool {
    let lower = word.to_ascii_lowercase();
    real_words().binary_search(&lower.as_str()).is_ok()
}

/// Every word of the bundled lists, sorted.
pub(super) fn real_words() -> &'static [&'static str] {
    static WORDS_SORTED: OnceLock<Vec<&'static str>> = OnceLock::new();
    WORDS_SORTED.get_or_init(|| {
        let mut all: Vec<&'static str> = WORDS.lines().filter_map(|l| l.split_whitespace().next()).chain(lexicon().members()).collect();
        all.sort_unstable();
        all.dedup();
        all
    })
}

/// The best candidate for an unknown lowercase word of five letters or more, already American.
fn choose(ix: &Index, lower: &str, capital: bool) -> Option<String> {
    let first = lower.as_bytes()[0];
    // (word, frequency) at one edit, and at two edits sharing the first letter (typos rarely change it).
    let (mut one, mut two): (Vec<Scored>, Vec<Scored>) = (Vec::new(), Vec::new());
    for (id, d) in candidates(ix, lower) {
        let (w, f) = ix.words[id as usize];
        match d {
            1 => one.push((w, f)),
            2 if w.as_bytes()[0] == first => two.push((w, f)),
            _ => {}
        }
    }
    let pool = if one.is_empty() {
        if lower.len() < MIN_LEN_TWO_EDITS || capital {
            return None;
        }
        two
    } else {
        // A two-edit word nearly as common as the best one-edit word: the typo could be either, so leave it.
        let best_one = one.iter().map(|c| c.1).max()?;
        if two.iter().map(|c| c.1).max().is_some_and(|f| f.saturating_mul(2) >= best_one) {
            return None;
        }
        one
    };
    let swaps: Vec<&str> = pool.iter().map(|c| c.0).filter(|w| is_swap(w, lower)).collect();
    if let [only] = swaps.as_slice() {
        return Some((*only).to_string());
    }
    let gap = pool.iter().map(|c| c.0.len().abs_diff(lower.len())).min()?;
    let mut near: Vec<Scored> = pool.into_iter().filter(|c| c.0.len().abs_diff(lower.len()) == gap).collect();
    near.sort_unstable_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));
    let (top, freq) = *near.first()?;
    if let Some((_, second)) = near.get(1)
        && freq < second.saturating_mul(DOMINANCE)
    {
        return None;
    }
    Some(lexicon().american(top, &|w| ix.by_word.contains_key(w)))
}
