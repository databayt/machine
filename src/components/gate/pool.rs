//! The pool: what this person says often, as 1-3-word phrases and whole prompts, for ghost-text
//! autocomplete and the suggestions list. Built from the ledger and the vocabulary's intents.
//!
//! Rust owns the index and a coarse cut (`candidates`); `pool-pure.ts` owns the one ranking formula
//! (frequency x recency x same department) and the match against the caret, so the two never drift.

use std::collections::HashMap;

use serde::Serialize;

use super::{ledger::Folded, redact::redact, vocab::Vocab};

/// Entries kept in the index: the most used win.
const MAX_ENTRIES: usize = 20_000;
/// A whole prompt longer than this is not worth offering back.
const MAX_PROMPT_CHARS: usize = 200;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PoolEntry {
    pub text: String,
    /// `prompt` (a whole sentence) or `gram` (1-3 words).
    pub kind: &'static str,
    pub dept: String,
    pub count: u32,
    /// ISO time of the latest use; empty for an intent.
    pub last: String,
}

/// The index, ready to answer.
#[derive(Debug, Default)]
pub struct Index {
    entries: Vec<PoolEntry>,
}

fn words(text: &str) -> Vec<&str> {
    text.split_whitespace()
        .map(|w| w.trim_matches(|c: char| !c.is_alphanumeric()))
        .filter(|w| !w.is_empty())
        .collect()
}

fn usable(text: &str) -> bool {
    let t = text.trim();
    !t.is_empty() && !t.starts_with('/') && !t.starts_with("##") && t.chars().count() <= MAX_PROMPT_CHARS && redact(t).1 == 0
}

impl Index {
    /// Builds the index from the folded ledger (the corrected text of every prompt that did not fail)
    /// and the vocabulary's intents. A prompt that holds a secret is never indexed.
    #[must_use]
    pub fn build(ledger: &[Folded], vocab: &Vocab) -> Self {
        let mut map: HashMap<(String, String, bool), (u32, String)> = HashMap::new();
        let mut add = |text: &str, dept: &str, count: u32, last: &str, whole: bool| {
            let slot = map.entry((text.to_owned(), dept.to_owned(), whole)).or_insert((0, String::new()));
            slot.0 += count;
            if last > slot.1.as_str() {
                last.clone_into(&mut slot.1);
            }
        };
        let mut feed = |text: &str, dept: &str, count: u32, last: &str| {
            let text = text.trim();
            if !usable(text) {
                return;
            }
            add(text, dept, count, last, true);
            let ws = words(text);
            for n in 1..=3usize {
                for w in ws.windows(n) {
                    // A one-letter word is no completion.
                    if n == 1 && w[0].chars().count() < 3 {
                        continue;
                    }
                    add(&w.join(" "), dept, count, last, false);
                }
            }
        };
        for f in ledger {
            if f.line.outcome == "fail" {
                continue;
            }
            let text = if f.line.corrected.is_empty() { &f.line.raw } else { &f.line.corrected };
            feed(text, f.line.dept.as_deref().unwrap_or(""), 1, &f.line.ts);
        }
        for i in &vocab.intents {
            feed(&i.text, &i.dept, i.count.max(1), "");
        }
        let mut entries: Vec<PoolEntry> = map
            .into_iter()
            .map(|((text, dept, whole), (count, last))| PoolEntry { text, kind: if whole { "prompt" } else { "gram" }, dept, count, last })
            .collect();
        entries.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| b.last.cmp(&a.last)).then_with(|| a.text.cmp(&b.text)));
        entries.truncate(MAX_ENTRIES);
        Self { entries }
    }

    /// How many entries the index holds.
    #[must_use]
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// At most `limit` entries that could complete `prefix`: those holding its last word, the
    /// department's own first, then the most used. The page ranks them.
    #[must_use]
    pub fn candidates(&self, prefix: &str, dept: &str, limit: usize) -> Vec<PoolEntry> {
        let last = prefix.split_whitespace().next_back().unwrap_or("").to_lowercase();
        // An empty prefix asks for suggestions, and only whole prompts can be suggested: a phrase has nothing to complete.
        let mut hit: Vec<&PoolEntry> = self
            .entries
            .iter()
            .filter(|e| if last.is_empty() { e.kind == "prompt" } else { e.text.to_lowercase().contains(&last) })
            .collect();
        hit.sort_by_key(|e| std::cmp::Reverse(u8::from(!dept.is_empty() && e.dept == dept)));
        hit.into_iter().take(limit).cloned().collect()
    }
}
