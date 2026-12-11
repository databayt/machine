use std::collections::{HashMap, HashSet};

use super::{
    engine::Engine,
    fold::{Folded, cmp16, js_round},
    folded::FVocab,
    points::{
        ADDRESS_POINTS, FORMULA_POINTS, ITEM_POINTS, KEYWORD_POINTS, MISROUTE_POINTS, PICK_MIN_MARGIN,
        PICK_MIN_SCORE, REPO_POINTS, SINGLE_WORD_MAX,
    },
    shapes::Scores,
    subs::{Address, Span, span_of},
};

impl Engine {
    /// Which department the words point at. A pack keyword is worth 3, a skill or agent of its items 2, a repo 1;
    /// learned phrases add their weight; misroutes subtract. The pick needs a score of at least 2 and a lead of
    /// at least 1, otherwise `dept` is none and the person's own choice stands.
    pub(super) fn score_depts(&self, f: &Folded, v: &FVocab, addr: Option<Address<'_>>) -> DeptScore {
        let mut t = Tally::default();
        self.score_words(f, &mut t);
        // A sub-department's word routes to its parent at the keyword weight.
        for h in self.sub_hits(f).iter().filter(|h| !h.parent) {
            t.add(&h.dept, KEYWORD_POINTS, format!("sub:{}:{}", h.sub, h.term));
        }
        // A prompt addressed to a door sub goes to its department, past the words of the rest of the sentence.
        if let Some(a) = addr {
            t.add(a.dept, ADDRESS_POINTS, format!("address:{}", a.sub));
        }
        self.score_formulas(f, &mut t);
        score_learned(f, v, &mut t);
        let mut ranked: Vec<(String, f64)> = t.scores.iter().map(|(d, s)| (d.clone(), js_round(s * 100.0) / 100.0)).collect();
        ranked.sort_by(|a, b| b.1.total_cmp(&a.1).then_with(|| cmp16(&a.0, &b.0)));
        let score = ranked.first().map_or(0.0, |r| r.1);
        let margin = js_round((score - ranked.get(1).map_or(0.0, |r| r.1)) * 100.0) / 100.0;
        let dept = ranked.first().filter(|_| score >= PICK_MIN_SCORE && margin >= PICK_MIN_MARGIN).map(|r| r.0.clone());
        let why = ranked.first().and_then(|r| t.why.get(&r.0)).cloned().unwrap_or_default();
        DeptScore { dept, score, margin, why, scores: Scores(ranked) }
    }

    /// Keywords, items and repos of every pack.
    fn score_words(&self, f: &Folded, t: &mut Tally) {
        // Every keyword's spans, so a keyword said only inside a longer one is spent by it and does not score again.
        let kw_spans: Vec<Span> = self.packs.iter().flat_map(|p| p.keywords.iter().filter(|k| !k.words.is_empty()).flat_map(|k| span_of(f, &k.words))).collect();
        let in_longer = |at: usize, len: usize| kw_spans.iter().any(|o| o.len > len && o.at <= at && o.at + o.len >= at + len);
        for p in &self.packs {
            t.ensure(&p.department);
            let mut seen: HashSet<&str> = HashSet::new();
            for k in &p.keywords {
                if k.key.is_empty() || !seen.insert(&k.key) {
                    continue;
                }
                if f.find(&k.words).into_iter().any(|at| !in_longer(at, k.words.len())) {
                    t.add(&p.department, KEYWORD_POINTS, format!("kw:{}", k.raw));
                }
            }
            for (kind, name, words) in &p.items {
                if f.has(words) {
                    t.add(&p.department, ITEM_POINTS, format!("{kind}:{name}"));
                }
            }
            for (repo, words) in &p.repos {
                if f.has(words) {
                    t.add(&p.department, REPO_POINTS, format!("repo:{repo}"));
                }
            }
        }
    }

    /// Formula triggers: the long phrases first, a word inside a matched one is spent; one hit per formula.
    fn score_formulas(&self, f: &Folded, t: &mut Tally) {
        let mut spent: HashSet<usize> = HashSet::new();
        let mut hit: HashSet<&str> = HashSet::new();
        for tr in &self.triggers {
            if hit.contains(tr.id.as_str()) {
                continue;
            }
            let at: Vec<usize> = f.find(&tr.w).into_iter().filter(|i| (0..tr.w.len()).any(|k| !spent.contains(&(i + k)))).collect();
            if at.is_empty() {
                continue;
            }
            for i in at {
                spent.extend(i..i + tr.w.len());
            }
            hit.insert(&tr.id);
            t.add(&tr.dept, FORMULA_POINTS, format!("formula:{}", tr.id));
        }
    }
}

/// Learned phrases (the long ones first; a word inside one that matched is spent) and misroutes.
fn score_learned(f: &Folded, v: &FVocab, t: &mut Tally) {
    let mut spent: HashSet<usize> = HashSet::new();
    for p in &v.phrases {
        let at: Vec<usize> = f.find(&p.words).into_iter().filter(|i| p.words.len() > 1 || !spent.contains(i)).collect();
        if at.is_empty() {
            continue;
        }
        if p.words.len() > 1 {
            for i in at {
                spent.extend(i..i + p.words.len());
            }
        }
        // A lone learned word is a weak hint; phrases keep their weight.
        let pts = if p.words.len() > 1 { p.weight } else { p.weight.min(SINGLE_WORD_MAX) };
        t.add(&p.dept, pts, format!("phrase:{}", p.raw));
    }
    for m in &v.misroutes {
        if f.has(&m.words) {
            t.add(&m.from, -MISROUTE_POINTS, format!("misroute:{}", m.raw));
        }
    }
}

#[derive(Default)]
struct Tally {
    scores: Vec<(String, f64)>,
    why: HashMap<String, Vec<String>>,
}

impl Tally {
    fn ensure(&mut self, dept: &str) {
        if !self.scores.iter().any(|(d, _)| d == dept) {
            self.scores.push((dept.to_owned(), 0.0));
        }
    }

    fn add(&mut self, dept: &str, pts: f64, reason: String) {
        self.ensure(dept);
        if let Some(s) = self.scores.iter_mut().find(|(d, _)| d == dept) {
            s.1 += pts;
        }
        self.why.entry(dept.to_owned()).or_default().push(reason);
    }
}

pub(super) struct DeptScore {
    pub(super) dept: Option<String>,
    pub(super) score: f64,
    pub(super) margin: f64,
    pub(super) why: Vec<String>,
    pub(super) scores: Scores,
}
