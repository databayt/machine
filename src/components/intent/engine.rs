use std::{collections::{HashMap, HashSet}, sync::LazyLock};

use regex::Regex;
use serde_json::Value;

use super::{
    categories::{Categories, sane_categories},
    fold::{FoldedDict, cmp16, tokenize, words_of},
    folded::{FMisroute, FPack, FPhrase, FVocab},
    inputs::{Pack, SkillItem},
    learn::Learned,
    points::SKILL_MIN_SCORE,
    route::merge_spans,
    shapes::SkillMatch,
};
use crate::gate::vocab::Vocab;

// ---- the engine ---------------------------------------------------------------------------------

#[derive(Debug, Clone)]
struct FItem {
    id: String,
    name: String,
    /// Each term as written and as words; the ones that fold to nothing are dropped.
    terms: Vec<(String, Vec<String>)>,
}

#[derive(Debug, Clone)]
pub(super) struct Trigger {
    pub(super) dept: String,
    pub(super) id: String,
    pub(super) w: Vec<String>,
}

/// Packs, categories and catalog folded once. Cheap to share; a read only folds its own text.
#[derive(Debug, Clone, Default)]
pub struct Engine {
    pub(super) packs: Vec<FPack>,
    known: HashSet<String>,
    /// Every formula trigger of every pack, the long phrases first.
    pub(super) triggers: Vec<Trigger>,
    catalog: Vec<FItem>,
    /// The dependencies of `pack:<dept>`: the department's own kit.
    kits: HashMap<String, HashSet<String>>,
    pub(super) categories: Categories,
    pub(super) learned: Learned,
}

static TRIGGERS_ON: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i-u:triggers on):?[\t\n\x0B\x0C\r \u{a0}\u{1680}\u{2000}-\u{200a}\u{2028}\u{2029}\u{202f}\u{205f}\u{3000}\u{feff}]*([^\n\r\u{2028}\u{2029}]+)$")
        .expect("the triggers pattern is valid")
});

/// The words a description lists after "Triggers on:" (the skills' frontmatter convention).
pub(super) fn triggers_of(description: &str) -> Vec<String> {
    TRIGGERS_ON
        .captures(description)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().split([',', '،']).map(|x| super::fold::js_trim(x).to_owned()).filter(|x| !x.is_empty()).collect())
        .unwrap_or_default()
}

impl Engine {
    /// Folds the packs, the categories (the file's JSON) and the catalog.
    #[must_use]
    pub fn new(packs: &[Pack], categories: &Value, catalog: &[SkillItem]) -> Self {
        let packs: Vec<FPack> = packs.iter().map(FPack::new).collect();
        let known = packs.iter().map(|p| p.department.clone()).collect();
        let mut triggers: Vec<Trigger> = packs
            .iter()
            .flat_map(|p| p.formulas.iter().flat_map(|f| f.triggers.iter().map(|w| Trigger { dept: p.department.clone(), id: f.id.clone(), w: w.clone() })))
            .collect();
        triggers.sort_by(|a, b| b.w.len().cmp(&a.w.len()).then_with(|| cmp16(&a.id, &b.id)));
        let mut kits: HashMap<String, HashSet<String>> = HashMap::new();
        let mut items = Vec::with_capacity(catalog.len());
        for i in catalog {
            if i.id.starts_with("pack:") {
                kits.entry(i.id.clone()).or_insert_with(|| i.dependencies.iter().cloned().collect());
            }
            if !i.id.starts_with("skill:") {
                continue;
            }
            let raws = i.keywords.iter().cloned().chain(triggers_of(&i.description)).chain((!i.title.is_empty()).then(|| i.title.clone())).chain(std::iter::once(i.name.clone()));
            let terms = raws.map(|t| (words_of(&t), t)).filter(|(w, _)| !w.is_empty()).map(|(w, t)| (t, w)).collect();
            items.push(FItem { id: i.id.clone(), name: i.name.clone(), terms });
        }
        Self { packs, known, triggers, catalog: items, kits, categories: sane_categories(categories), learned: Learned::default() }
    }

    /// The same engine with what kun's labelled questions teach about the departments it has.
    #[must_use]
    pub fn learn_from(mut self, kun: &std::path::Path) -> Self {
        let mut learned = Learned::new(self.packs.iter().map(|p| p.department.clone()).collect());
        for p in &self.packs {
            for k in &p.keywords {
                learned.add(&k.raw, &p.department);
            }
        }
        for t in &self.triggers {
            learned.add(&t.w.join(" "), &t.dept);
        }
        learned.read_kun(kun);
        self.learned = learned;
        self
    }

    /// The vocabulary folded against these packs.
    #[must_use]
    pub fn fold_vocab(&self, v: &Vocab) -> FVocab {
        let mut phrases: Vec<FPhrase> = v
            .phrases
            .iter()
            .filter(|p| self.known.contains(&p.dept) && p.weight.is_finite())
            .map(|p| FPhrase { raw: p.phrase.clone(), dept: p.dept.clone(), weight: p.weight, words: words_of(&p.phrase) })
            .filter(|p| !p.words.is_empty())
            .collect();
        phrases.sort_by_key(|p| std::cmp::Reverse(p.words.len()));
        let misroutes = v.misroutes.iter().filter(|m| self.known.contains(&m.from)).map(|m| FMisroute { raw: m.phrase.clone(), from: m.from.clone(), words: words_of(&m.phrase) }).filter(|m| !m.words.is_empty()).collect();
        FVocab { raw_dictionary: v.dictionary.clone(), dict: FoldedDict::new(&v.dictionary), phrases, misroutes, taught: super::folded::Taught::new() }
    }

    /// The pack of a department.
    #[must_use]
    pub fn pack(&self, dept: &str) -> Option<&FPack> {
        self.packs.iter().find(|p| p.department == dept)
    }

    /// The task categories.
    #[must_use]
    pub const fn categories(&self) -> &Categories {
        &self.categories
    }

    /// Skills the text names, best first. A phrase outscores a word, the department's kit outscores the rest,
    /// a hidden skill never appears. Spans point into the original text.
    #[must_use]
    pub fn match_skills(&self, text: &str, dept: &str, hidden: &[String]) -> Vec<SkillMatch> {
        let toks = tokenize(text);
        if toks.is_empty() {
            return Vec::new();
        }
        let kit = self.kits.get(&format!("pack:{dept}"));
        let mut out = Vec::new();
        for item in &self.catalog {
            if hidden.iter().any(|h| *h == item.id || *h == item.name) {
                continue;
            }
            let in_kit = kit.is_some_and(|k| k.contains(&item.id));
            let mut best = 0.0_f64;
            let mut spans: Vec<[usize; 2]> = Vec::new();
            for (term, words) in &item.terms {
                for i in 0..toks.len() {
                    if i + words.len() > toks.len() {
                        break;
                    }
                    if !words.iter().enumerate().all(|(k, w)| toks[i + k].norm == *w) {
                        continue;
                    }
                    // A phrase of two words or more is worth 3; a single word 1; the department's own kit adds 2.
                    let base = if words.len() > 1 { 3.0 } else { 1.0 };
                    best = best.max(base + if in_kit { 2.0 } else { 0.0 } + if *term == item.name { 0.5 } else { 0.0 });
                    spans.push([toks[i].start, toks[i + words.len() - 1].end]);
                }
            }
            if best >= SKILL_MIN_SCORE {
                out.push(SkillMatch { id: item.id.clone(), name: item.name.clone(), score: best, spans: merge_spans(spans) });
            }
        }
        out.sort_by(|a, b| b.score.total_cmp(&a.score).then_with(|| cmp16(&a.name, &b.name)));
        out
    }

}
