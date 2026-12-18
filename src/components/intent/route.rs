use std::cmp::Ordering;

use super::{fold::{Folded, cmp16, utf16_len, words_of}, folded::{FFormula, FPack}, inputs::Route};

/// Sorted, with overlapping or touching spans joined.
#[must_use]
pub fn merge_spans(mut spans: Vec<[usize; 2]>) -> Vec<[usize; 2]> {
    spans.sort_unstable();
    let mut out: Vec<[usize; 2]> = Vec::new();
    for [a, b] in spans {
        match out.last_mut() {
            Some(last) if a <= last[1] => last[1] = last[1].max(b),
            _ => out.push([a, b]),
        }
    }
    out
}

/// The formula of `pack` the text names: the one with the longest trigger phrase found (words, then characters),
/// ties by id so the same text always gives the same formula.
pub(super) fn match_formula<'a>(f: &Folded, pack: &'a FPack) -> Option<&'a FFormula> {
    let mut best: Option<(&FFormula, usize, usize)> = None;
    for fm in &pack.formulas {
        for w in &fm.triggers {
            if !f.has(w) {
                continue;
            }
            let (words, chars) = (w.len(), utf16_len(&w.join(" ")));
            let better = best.is_none_or(|(b, bw, bc)| words.cmp(&bw).then(chars.cmp(&bc)).then_with(|| cmp16(&b.id, &fm.id)) == Ordering::Greater);
            if better {
                best = Some((fm, words, chars));
            }
        }
    }
    best.map(|b| b.0)
}

/// Whether the text asks to act now ("do it", "now", "نفذ", "الآن").
#[must_use]
pub fn asks_to_act(text: &str) -> bool {
    const WORDS: [&str; 6] = ["now", "asap", "نفذ", "نفذها", "نفذه", "الان"];
    const PAIRS: [&str; 3] = ["do it", "go ahead", "right now"];
    let w = words_of(text);
    if w.iter().any(|x| WORDS.contains(&x.as_str())) {
        return true;
    }
    let joined = format!(" {} ", w.join(" "));
    PAIRS.iter().any(|p| joined.contains(&format!(" {p} ")))
}

/// Whether the text asks for a plan ("plan the…", "make a plan", "خطط", "ضع خطة"), so the run starts in plan mode. "The
/// payment plan is wrong" does not.
#[must_use]
pub fn asks_to_plan(text: &str) -> bool {
    const FIRST: [&str; 5] = ["plan", "planning", "خطط", "خططي", "خطه"];
    const ASKS: [&str; 12] = ["a plan", "plan first", "plan this", "plan it", "plan how", "with plan", "ضع خطه", "اعمل خطه", "اكتب خطه", "جهز خطه", "اعطني خطه", "خطه اولا"];
    let w = words_of(text);
    let start = usize::from(w.first().is_some_and(|x| x == "please"));
    let joined = format!(" {} ", w.join(" "));
    w.get(start).is_some_and(|x| FIRST.contains(&x.as_str())) || ASKS.iter().any(|p| joined.contains(&format!(" {p} ")))
}

/// The pack's default route; `do` (or its first working route) when the text asks to act now.
pub(super) fn pick_route<'a>(text: &str, pack: Option<&'a FPack>) -> Option<&'a Route> {
    let pack = pack.filter(|p| !p.routes.is_empty())?;
    let by_id = |id: Option<&str>| id.and_then(|id| pack.routes.iter().find(|r| r.id == id));
    if asks_to_act(text) {
        return by_id(Some("do")).or_else(|| pack.routes.iter().find(|r| r.mode.as_deref() != Some("plan"))).or_else(|| by_id(pack.default_route.as_deref())).or_else(|| pack.routes.first());
    }
    by_id(pack.default_route.as_deref()).or_else(|| pack.routes.first())
}

/// A repo of the pack the text names, else the repo already selected.
pub(super) fn repo_of(f: &Folded, pack: Option<&FPack>, selected: Option<&str>) -> Option<String> {
    if let Some(p) = pack {
        for (r, w) in &p.repos {
            if f.has(w) {
                return Some(r.clone());
            }
        }
    }
    selected.filter(|s| !s.is_empty()).map(str::to_owned)
}
