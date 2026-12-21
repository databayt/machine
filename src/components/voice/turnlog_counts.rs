//! The counts under the Converse block of the latency report: what the brain's side of the turns looked like.

use std::{collections::BTreeMap, fmt::Write as _};

use serde::Serialize;

use super::{TurnMode, TurnRow};

/// Counts over the Converse rows. Rows from before the server's `timing` carry none of it and count for nothing here.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Counts {
    /// Converse turns counted.
    pub turns: usize,
    /// Turns that carry the server's timing.
    pub timed: usize,
    /// Where the company brief came from, by code.
    pub brief: BTreeMap<String, usize>,
    /// What the knowledge search did, by code.
    pub notes: BTreeMap<String, usize>,
    /// Timed turns that read the prompt cache (`read > 0`).
    pub cache_read: usize,
    /// Turns answered by the early stream.
    pub early: usize,
    /// Timed turns whose server named the instance that answered.
    pub placed: usize,
    /// Of those, the turns that started their instance (`n == 1`) and so waited for it.
    pub started: usize,
    /// Turns answered in a language other than the page's, by pair (`ar on an en page`).
    pub crossed: BTreeMap<String, usize>,
    /// Replies cut before any of their sound was heard, by what cut them (`?`: a row from before the code existed).
    pub unheard: BTreeMap<String, usize>,
    /// The turn judge's percents, for the turns whose person went on talking and for the others.
    pub went_on: Vec<u8>,
    pub finished: Vec<u8>,
}

fn bump(map: &mut BTreeMap<String, usize>, key: Option<&String>) {
    if let Some(k) = key {
        *map.entry(k.clone()).or_insert(0) += 1;
    }
}

fn list(map: &BTreeMap<String, usize>) -> String {
    if map.is_empty() {
        return "-".to_owned();
    }
    map.iter().map(|(k, n)| format!("{k} {n}")).collect::<Vec<_>>().join(", ")
}

/// The median of some percents and how many there are.
fn middle(of: &[u8]) -> String {
    let mut v: Vec<u32> = of.iter().map(|p| u32::from(*p)).collect();
    v.sort_unstable();
    super::percentile(&v, 50).map_or_else(|| "-".to_owned(), |p| format!("p50 {p} (n={})", v.len()))
}

impl Counts {
    #[must_use]
    pub fn of(rows: &[TurnRow]) -> Self {
        let mut c = Self::default();
        for r in rows.iter().filter(|r| r.mode == TurnMode::Converse) {
            c.turns += 1;
            c.early += usize::from(r.early);
            if let Some(p) = r.finished {
                if r.cut.as_deref() == Some("more") { &mut c.went_on } else { &mut c.finished }.push(p);
            }
            if r.ms.first_audio.is_none() && r.ms.interrupt.is_some() {
                *c.unheard.entry(r.cut.clone().unwrap_or_else(|| "?".to_owned())).or_insert(0) += 1;
            }
            if let (Some(lang), Some(page)) = (&r.lang, &r.page)
                && lang != page
            {
                *c.crossed.entry(format!("{lang} on an {page} page")).or_insert(0) += 1;
            }
            if let Some(k) = &r.kun {
                c.timed += 1;
                bump(&mut c.brief, k.from.as_ref());
                bump(&mut c.notes, k.found.as_ref());
                c.cache_read += usize::from(k.read.unwrap_or(0) > 0);
                c.placed += usize::from(k.n.is_some());
                c.started += usize::from(k.n == Some(1));
            }
        }
        c
    }

    /// The one line under the Converse block; empty when no turn carries anything to count.
    #[must_use]
    pub fn line(&self) -> String {
        let mut out = String::new();
        if self.timed > 0 || self.early > 0 {
            let _ = writeln!(
                out,
                "  kun counts: brief {}; notes {}; prompt cache read on {} of {} timed turns; early stream answered {} of {} turns",
                list(&self.brief),
                list(&self.notes),
                self.cache_read,
                self.timed,
                self.early,
                self.turns
            );
        }
        if !self.unheard.is_empty() {
            let _ = writeln!(out, "  replies cut before any sound: {} of {} turns ({})", self.unheard.values().sum::<usize>(), self.turns, list(&self.unheard));
        }
        if !self.went_on.is_empty() || !self.finished.is_empty() {
            let _ = writeln!(out, "  turn judge, percent finished: went on talking {}; had finished {}", middle(&self.went_on), middle(&self.finished));
        }
        if !self.crossed.is_empty() {
            let pairs: Vec<String> = self.crossed.iter().map(|(k, n)| format!("{k}: {n}")).collect();
            let _ = writeln!(out, "  turns answered in another language than the page's: {}", pairs.join(", "));
        }
        if self.placed > 0 {
            let _ = writeln!(out, "  kun instances: {} of {} turns started the instance that answered them", self.started, self.placed);
        }
        out
    }
}
