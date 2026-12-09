use std::collections::HashSet;

use super::{engine::Engine, fold::{Folded, cmp16}, points::{FORMULA_POINTS, KEYWORD_POINTS}};

impl Engine {
    /// The sub-department of `dept` the text points at: the one with the most points (a keyword hit is 3, the matched
    /// formula belonging to it 3). None when nothing hits, or when two tie.
    pub(super) fn pick_sub(&self, f: &Folded, dept: &str, formula: Option<&str>) -> Option<String> {
        let pack = self.pack(dept).filter(|p| !p.subs.is_empty())?;
        let mut points: Vec<(String, f64)> = Vec::new();
        let mut add = |name: &str, pts: f64| match points.iter_mut().find(|(n, _)| n == name) {
            Some(p) => p.1 += pts,
            None => points.push((name.to_owned(), pts)),
        };
        for h in self.sub_hits(f).iter().filter(|h| h.dept == dept) {
            add(&h.sub, KEYWORD_POINTS);
        }
        if let Some(id) = formula {
            for s in pack.subs.iter().filter(|s| s.formulas.iter().any(|x| x == id)) {
                add(&s.name, FORMULA_POINTS);
            }
        }
        points.sort_by(|a, b| b.1.total_cmp(&a.1).then_with(|| cmp16(&a.0, &b.0)));
        let top = points.first()?;
        (top.1 > points.get(1).map_or(0.0, |n| n.1)).then(|| top.0.clone())
    }

    /// The words of every sub-department found in the text. A word that a parent keyword already spends scores once,
    /// at the parent, and a hit inside a longer parent keyword, formula trigger or other sub word is dropped.
    pub(super) fn sub_hits(&self, f: &Folded) -> Vec<SubHit> {
        let mut parent_keys: HashSet<String> = HashSet::new();
        let mut longer: Vec<Span> = Vec::new();
        for p in &self.packs {
            for t in p.keywords.iter().filter(|t| !t.words.is_empty()) {
                parent_keys.insert(format!("{}:{}", p.department, t.key));
                longer.extend(span_of(f, &t.words));
            }
            for fm in &p.formulas {
                for w in &fm.triggers {
                    longer.extend(span_of(f, w));
                }
            }
        }
        let mut seen: HashSet<String> = HashSet::new();
        let mut cands: Vec<(SubHit, Span)> = Vec::new();
        for p in &self.packs {
            for s in &p.subs {
                for t in &s.terms {
                    let key = format!("{}:{}", p.department, t.key);
                    if t.words.is_empty() || !seen.insert(format!("{}:{key}", s.name)) {
                        continue;
                    }
                    for sp in span_of(f, &t.words) {
                        cands.push((SubHit { dept: p.department.clone(), sub: s.name.clone(), term: t.raw.clone(), key: t.key.clone(), parent: parent_keys.contains(&key) }, sp));
                    }
                }
            }
        }
        let all: Vec<Span> = longer.into_iter().chain(cands.iter().map(|c| c.1)).collect();
        let mut once: HashSet<String> = HashSet::new();
        cands
            .into_iter()
            .filter(|(_, c)| !all.iter().any(|o| o.len > c.len && o.at <= c.at && o.at + o.len >= c.at + c.len))
            .filter(|(h, _)| once.insert(format!("{}:{}:{}", h.dept, h.sub, h.key)))
            .map(|(h, _)| h)
            .collect()
    }

}

#[derive(Clone, Copy)]
pub(super) struct Span {
    pub(super) at: usize,
    pub(super) len: usize,
}

pub(super) fn span_of(f: &Folded, w: &[String]) -> Vec<Span> {
    f.find(w).into_iter().map(|at| Span { at, len: w.len() }).collect()
}

pub(super) struct SubHit {
    pub(super) dept: String,
    pub(super) sub: String,
    pub(super) term: String,
    key: String,
    pub(super) parent: bool,
}
