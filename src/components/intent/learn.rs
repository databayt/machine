//! The reader's second opinion on the department, learned from kun's labelled questions (`departments/*/bank.jsonl`) and
//! the packs' own phrases. The words of the packs only match what they list, so "check my inbox for interview invites"
//! matched nothing; this weighs every word of the sentence by how much more one department uses it than the rest
//! (complement naive Bayes). Counted once when the index is built, then a few table reads a message: no model, no network.
//!
//! The constants were chosen by cross-validation on the bank's `train` questions. Its `holdout` questions are never read
//! here, so the exam's holdout numbers stay a fair test.

use std::{collections::{HashMap, HashSet}, path::Path};

use serde_json::Value;

use super::fold::words_of;

/// Smoothing: how much an unseen word counts.
const ALPHA: f64 = 0.3;
/// The lead over the second department needed to pick when the packs' words picked none...
const LEAD_ALONE: f64 = 4.0;
/// ...and to overrule the pick they made.
const LEAD_OVER: f64 = 3.0;
/// A shorter text says too little.
const MIN_WORDS: usize = 3;

/// What people say that belongs to no department: greetings, thanks, a yes, carrying on. Learned as a department of its own,
/// so such a line stays where the person is.
const SMALL_TALK: [&str; 18] = [
    "hi hello hey good morning good evening", "how are you today", "thank you so much, that was great", "thanks, perfect, well done",
    "yes please, go ahead, do that", "no, stop, never mind", "ok let's continue where we left off", "carry on from before, keep going",
    "what did you say, say that again", "can you repeat the last answer", "try again, that is not what I meant", "tell me more about it",
    "مرحبا السلام عليكم صباح الخير مساء الخير", "كيف حالك اليوم", "شكرا جزيلا يعطيك العافية", "نعم تمام كمل", "لا خلاص وقف", "وين وصلنا نكمل من قبل",
];

/// A folded word without the parts that only join it to the sentence.
fn stem(w: &str) -> &str {
    for p in ["وال", "بال", "لل"] {
        if let Some(rest) = w.strip_prefix(p).filter(|r| r.chars().count() >= 3) {
            return rest;
        }
    }
    w.strip_suffix('s').filter(|r| r.is_ascii() && r.len() >= 4).unwrap_or(w)
}

fn bag(words: &[String]) -> HashSet<&str> {
    words.iter().map(|w| stem(w)).collect()
}

/// Word counts by department.
#[derive(Debug, Clone, Default)]
pub(super) struct Learned {
    depts: Vec<String>,
    /// Word, then how many examples of each department hold it.
    counts: HashMap<String, Vec<f64>>,
    totals: Vec<f64>,
}

impl Learned {
    /// A table for these departments, and an unnamed one for small talk.
    pub(super) fn new(mut depts: Vec<String>) -> Self {
        depts.push(String::new());
        let mut table = Self { totals: vec![0.0; depts.len()], depts, counts: HashMap::new() };
        for s in SMALL_TALK {
            table.add(s, "");
        }
        table
    }

    /// One example: `text` belongs to `dept`. A department the table does not have is skipped.
    pub(super) fn add(&mut self, text: &str, dept: &str) {
        let Some(d) = self.depts.iter().position(|x| x == dept) else { return };
        for w in bag(&words_of(text)) {
            self.counts.entry(w.to_owned()).or_insert_with(|| vec![0.0; self.depts.len()])[d] += 1.0;
            self.totals[d] += 1.0;
        }
    }

    /// Every department's score for these words, best first; `without` is the department of an example to leave out (the
    /// text itself, when an exam asks a question the table has learned). None for a short text or words it never saw.
    fn rank(&self, words: &[String], without: Option<&str>) -> Option<Vec<(usize, f64)>> {
        if words.len() < MIN_WORDS || self.depts.len() < 2 {
            return None;
        }
        let out = without.and_then(|w| self.depts.iter().position(|d| d == w));
        let bag = bag(words);
        let mut totals = self.totals.clone();
        if let Some(o) = out {
            totals[o] -= bag.iter().filter(|w| self.counts.contains_key(**w)).fold(0.0, |n, _| n + 1.0);
        }
        let seen: Vec<Vec<f64>> = bag
            .iter()
            .filter_map(|w| self.counts.get(*w))
            .map(|c| {
                let mut c = c.clone();
                if let Some(o) = out {
                    c[o] -= 1.0;
                }
                c
            })
            .filter(|c| c.iter().any(|n| *n > 0.0))
            .collect();
        if seen.is_empty() {
            return None;
        }
        let all: f64 = totals.iter().sum();
        let size = self.counts.keys().fold(0.0, |n, _| n + 1.0) * ALPHA;
        let mut scores: Vec<(usize, f64)> = (0..self.depts.len())
            .map(|d| {
                let s = seen
                    .iter()
                    .map(|c| {
                        let rest: f64 = c.iter().sum::<f64>() - c[d];
                        ((c[d] + ALPHA) / (totals[d] + size)).ln() - ((rest + ALPHA) / (all - totals[d] + size)).ln()
                    })
                    .sum();
                (d, s)
            })
            .collect();
        scores.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
        Some(scores)
    }

    /// The best department and its lead over the second.
    pub(super) fn guess(&self, words: &[String], without: Option<&str>) -> Option<(&str, f64)> {
        let scores = self.rank(words, without)?;
        Some((self.depts[scores[0].0].as_str(), scores[0].1 - scores[1].1)).filter(|_| scores[0].1 > 0.0)
    }

    /// How much more the whole sentence reads like `home` than like `other`; None when it cannot be said.
    pub(super) fn lean(&self, words: &[String], home: &str, other: &str, without: Option<&str>) -> Option<f64> {
        let scores = self.rank(words, without)?;
        let of = |d: &str| scores.iter().find(|(i, _)| self.depts[*i] == d).map(|s| s.1);
        Some(of(home)? - of(other)?)
    }

    /// The department to use instead of `picked` (what the packs' words chose), or none to keep it. Pure.
    pub(super) fn instead(&self, words: &[String], picked: Option<&str>, without: Option<&str>) -> Option<&str> {
        let (dept, lead) = self.guess(words, without)?;
        let need = if picked.is_some() { LEAD_OVER } else { LEAD_ALONE };
        (!dept.is_empty() && picked != Some(dept) && lead >= need).then_some(dept)
    }

    /// Adds the bank's `train` questions and each formula's label and intent under `<kun>/departments`.
    pub(super) fn read_kun(&mut self, kun: &Path) {
        for name in self.depts.iter().cloned().chain(std::iter::once("_shared".to_owned())).collect::<Vec<_>>() {
            let bank = std::fs::read_to_string(kun.join("departments").join(&name).join("bank.jsonl")).unwrap_or_default();
            for q in bank.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()) {
                let dept = q["formula"].as_str().and_then(|f| f.split('.').next()).or_else(|| q["dept"].as_str());
                if let (Some("train"), Some(text), Some(dept)) = (q["split"].as_str(), q["prompt"].as_str(), dept) {
                    self.add(text, dept);
                }
            }
            for (file, _) in crate::pack::formula_files(kun, &name) {
                let Some(head) = std::fs::read_to_string(file).ok().and_then(|raw| crate::pack::formula_header(&raw)) else { continue };
                for text in [&head["label"]["en"], &head["label"]["ar"], &head["when"]["intent"]].into_iter().filter_map(Value::as_str) {
                    self.add(text, &name);
                }
            }
        }
    }
}

#[cfg(test)]
#[path = "learn_test.rs"]
mod tests;
