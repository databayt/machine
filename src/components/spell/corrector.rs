//! The corrector: a symmetric-delete index (`SymSpell`) and the rules that decide when a candidate is sure enough.

use std::{
    collections::{HashMap, HashSet},
    sync::OnceLock,
};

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

struct Index {
    words: Vec<(&'static str, u64)>,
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

/// Optimal string alignment distance (substitution, insertion, deletion, adjacent swap), at most `limit`, else `None`.
fn distance(from: &[u8], to: &[u8], limit: usize) -> Option<usize> {
    if from.len().abs_diff(to.len()) > limit {
        return None;
    }
    let width = to.len() + 1;
    let mut grid = vec![0usize; (from.len() + 1) * width];
    for (col, cell) in grid.iter_mut().take(width).enumerate() {
        *cell = col;
    }
    for row in 1..=from.len() {
        grid[row * width] = row;
        for col in 1..=to.len() {
            let cost = usize::from(from[row - 1] != to[col - 1]);
            let up = grid[(row - 1) * width + col] + 1;
            let left = grid[row * width + col - 1] + 1;
            let diag = grid[(row - 1) * width + col - 1] + cost;
            let mut best = up.min(left).min(diag);
            if row > 1 && col > 1 && from[row - 1] == to[col - 2] && from[row - 2] == to[col - 1] {
                best = best.min(grid[(row - 2) * width + col - 2] + 1);
            }
            grid[row * width + col] = best;
        }
    }
    let last = grid[from.len() * width + to.len()];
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

/// The fix for `word`, in the case of its first letter, or `None`. A fix is returned only when the word is at least three
/// letters, alphabetic, not in the dictionary and not ALL CAPS or mixed case; the best candidate is one edit away (two when
/// the word has six letters or more, and is not capitalised, which may be a name) and at least five times as frequent as
/// the runner-up at that distance.
#[must_use]
pub fn fix(word: &str) -> Option<String> {
    if word.chars().count() < MIN_LEN || !word.bytes().all(|b| b.is_ascii_alphabetic()) {
        return None;
    }
    let capital = word.as_bytes()[0].is_ascii_uppercase();
    let rest = &word[1..];
    if rest.bytes().any(|b| b.is_ascii_uppercase()) {
        return None; // ALL CAPS (API) or mixed case (iPhone, GitHub): a name or an acronym
    }
    let lower = word.to_ascii_lowercase();
    let ix = index();
    if ix.by_word.contains_key(lower.as_str()) {
        return None;
    }
    let found = candidates(ix, &lower);
    let best = found.iter().map(|(_, d)| *d).min()?;
    if best == 2 && (lower.len() < MIN_LEN_TWO_EDITS || capital) {
        return None;
    }
    let mut at_best: Vec<(&str, u64)> = found
        .iter()
        // Typos rarely change the first letter: with two edits, it must agree.
        .filter(|(id, d)| *d == best && (best == 1 || ix.words[*id as usize].0.as_bytes()[0] == lower.as_bytes()[0]))
        .map(|(id, _)| ix.words[*id as usize])
        .collect();
    at_best.sort_unstable_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));
    let (top, freq) = *at_best.first()?;
    if let Some((_, second)) = at_best.get(1)
        && freq < second.saturating_mul(DOMINANCE)
    {
        return None;
    }
    Some(if capital {
        let mut c = top.chars();
        c.next().map(|f| f.to_ascii_uppercase().to_string() + c.as_str())?
    } else {
        top.to_string()
    })
}
