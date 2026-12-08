//! intent — the page's message reader, in Rust: department scoring, formula and sub-department matching,
//! route, skills, the structured task (`gate/pure.ts`, `gate/task.ts`, `chat/keywords.ts`).
//!
//! A port, not a redesign: the same inputs give the same JSON, which `parity.fixture.json` checks case by case.
//! The packs, vocabulary, categories and catalog are folded once into an [`Engine`]; a read only folds the text.

use std::{
    cmp::Ordering,
    collections::{BTreeMap, HashMap, HashSet},
    sync::LazyLock,
};

use regex::Regex;
use serde::{Deserialize, Deserializer, Serialize, Serializer, ser::SerializeMap};
use serde_json::Value;

use super::fold::{Folded, FoldedDict, Fix, cmp16, correct, js_round, js_words, tokenize, utf16_len, words_of};
use crate::gate::vocab::Vocab;

/// A keyword of the pack is worth this much.
pub const KEYWORD_POINTS: f64 = 3.0;
/// A skill or agent of the pack's items named in the text.
pub const ITEM_POINTS: f64 = 2.0;
/// A repo of the pack named in the text.
pub const REPO_POINTS: f64 = 1.0;
/// A formula trigger phrase of the pack named in the text (once per formula).
pub const FORMULA_POINTS: f64 = 3.0;
/// A misroute subtracts this much from the department that got it wrong.
pub const MISROUTE_POINTS: f64 = 3.0;
/// The most a single learned word may add.
pub const SINGLE_WORD_MAX: f64 = 3.0;
/// A pick needs at least this score...
pub const PICK_MIN_SCORE: f64 = 2.0;
/// ...and this lead over the second.
pub const PICK_MIN_MARGIN: f64 = 1.0;
/// The text must have at least this many words before it is routed.
pub const PROBE_MIN_WORDS: usize = 3;
/// The lowest score at which a skill is offered or underlined.
pub const SKILL_MIN_SCORE: f64 = 2.0;
/// How the assumption about a hand-picked department starts.
pub const HAND_PICKED: &str = "The department is ";

/// A number as the page writes it: a whole one without a decimal point.
// `serialize_with` hands the field by reference.
#[allow(clippy::cast_possible_truncation, clippy::float_cmp, clippy::trivially_copy_pass_by_ref)]
fn ser_num<S: Serializer>(v: &f64, s: S) -> Result<S::Ok, S::Error> {
    if v.is_finite() && v.fract() == 0.0 && v.abs() < 1e15 {
        s.serialize_i64(*v as i64)
    } else {
        s.serialize_f64(*v)
    }
}

/// `null` or a missing field is the empty value.
fn nz<'de, D: Deserializer<'de>, T: Deserialize<'de> + Default>(d: D) -> Result<T, D::Error> {
    Ok(Option::<T>::deserialize(d)?.unwrap_or_default())
}

// ---- the inputs, as the page's types have them --------------------------------------------------

/// English and Arabic words.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Terms {
    #[serde(default, deserialize_with = "nz")]
    pub en: Vec<String>,
    #[serde(default, deserialize_with = "nz")]
    pub ar: Vec<String>,
}

impl Terms {
    fn all(&self) -> impl Iterator<Item = &String> {
        self.en.iter().chain(&self.ar)
    }
}

/// One route of a pack; only what the gate reports.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Route {
    #[serde(default, deserialize_with = "nz")]
    pub id: String,
    pub mode: Option<String>,
    pub lane: Option<String>,
    pub agent: Option<String>,
}

/// A formula of a pack as the gate reads it.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct PackFormula {
    #[serde(default, deserialize_with = "nz")]
    pub id: String,
    pub route: Option<String>,
    #[serde(default, deserialize_with = "nz")]
    pub triggers: Terms,
}

/// A sub-department of a pack.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct PackSub {
    #[serde(default, deserialize_with = "nz")]
    pub name: String,
    #[serde(default, deserialize_with = "nz")]
    pub keywords: Terms,
    #[serde(default, deserialize_with = "nz")]
    pub formulas: Vec<String>,
}

/// A department's pack, in the shape of `gate::GatePack` serialized (and the page's `GatePack`).
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Pack {
    pub department: String,
    #[serde(default, deserialize_with = "nz")]
    pub keywords: Terms,
    #[serde(default, deserialize_with = "nz")]
    pub items: Vec<String>,
    #[serde(default, deserialize_with = "nz")]
    pub repos: Vec<String>,
    #[serde(default, deserialize_with = "nz")]
    pub routes: Vec<Route>,
    pub default_route: Option<String>,
    pub lead: Option<String>,
    #[serde(default, deserialize_with = "nz")]
    pub formulas: Vec<PackFormula>,
    #[serde(default, deserialize_with = "nz")]
    pub sub_rules: Vec<PackSub>,
}

/// The fields of a catalog item the matcher reads.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct SkillItem {
    pub id: String,
    #[serde(default, deserialize_with = "nz")]
    pub name: String,
    #[serde(default, deserialize_with = "nz")]
    pub title: String,
    #[serde(default, deserialize_with = "nz")]
    pub description: String,
    #[serde(default, deserialize_with = "nz")]
    pub keywords: Vec<String>,
    #[serde(default, deserialize_with = "nz")]
    pub dependencies: Vec<String>,
}

// ---- folded forms -------------------------------------------------------------------------------

/// A term of a pack: as written (the reasons quote it), as words, and the words joined.
#[derive(Debug, Clone)]
struct Term {
    raw: String,
    words: Vec<String>,
    key: String,
}

impl Term {
    fn new(raw: &str) -> Self {
        let words = words_of(raw);
        Self { raw: raw.to_owned(), key: words.join(" "), words }
    }
}

fn terms_of(t: &Terms) -> Vec<Term> {
    t.all().map(|s| Term::new(s)).collect()
}

#[derive(Debug, Clone)]
struct FFormula {
    id: String,
    route: Option<String>,
    /// The trigger phrases that fold to something, English then Arabic.
    triggers: Vec<Vec<String>>,
}

#[derive(Debug, Clone)]
struct FSub {
    name: String,
    /// The name, then the keywords.
    terms: Vec<Term>,
    formulas: Vec<String>,
}

/// A pack with every term folded.
#[derive(Debug, Clone)]
pub struct FPack {
    pub department: String,
    keywords: Vec<Term>,
    items: Vec<(String, String, Vec<String>)>,
    repos: Vec<(String, Vec<String>)>,
    routes: Vec<Route>,
    default_route: Option<String>,
    lead: Option<String>,
    formulas: Vec<FFormula>,
    subs: Vec<FSub>,
}

impl FPack {
    fn new(p: &Pack) -> Self {
        Self {
            department: p.department.clone(),
            keywords: terms_of(&p.keywords),
            items: p
                .items
                .iter()
                .map(|item| {
                    let mut parts = item.split(':');
                    let kind = parts.next().unwrap_or_default().to_owned();
                    let name = parts.next().unwrap_or_default().to_owned();
                    let words = words_of(&name);
                    (kind, name, words)
                })
                .collect(),
            repos: p.repos.iter().map(|r| (r.clone(), words_of(r))).collect(),
            routes: p.routes.clone(),
            default_route: p.default_route.clone(),
            lead: p.lead.clone(),
            formulas: p
                .formulas
                .iter()
                .map(|f| FFormula {
                    id: f.id.clone(),
                    route: f.route.clone().filter(|r| !r.is_empty()),
                    triggers: f.triggers.all().map(|t| words_of(t)).filter(|w| !w.is_empty()).collect(),
                })
                .collect(),
            subs: p
                .sub_rules
                .iter()
                .map(|s| FSub {
                    name: s.name.clone(),
                    terms: std::iter::once(Term::new(&s.name)).chain(s.keywords.all().map(|k| Term::new(k))).collect(),
                    formulas: s.formulas.clone(),
                })
                .collect(),
        }
    }

    /// The repos of the pack, as written.
    #[must_use]
    pub fn repos(&self) -> Vec<&str> {
        self.repos.iter().map(|(r, _)| r.as_str()).collect()
    }
}

// ---- the vocabulary -----------------------------------------------------------------------------

#[derive(Debug, Clone)]
struct FPhrase {
    raw: String,
    dept: String,
    weight: f64,
    words: Vec<String>,
}

#[derive(Debug, Clone)]
struct FMisroute {
    raw: String,
    from: String,
    words: Vec<String>,
}

/// The learned vocabulary folded against the packs it may score.
#[derive(Debug, Clone, Default)]
pub struct FVocab {
    raw_dictionary: BTreeMap<String, String>,
    dict: FoldedDict,
    /// Known departments only, finite weights only, the longest phrase first.
    phrases: Vec<FPhrase>,
    misroutes: Vec<FMisroute>,
}

impl FVocab {
    /// The vocabulary minus the dictionary fixes the person undid (`from→to` keys), as `withoutRejected` does.
    #[must_use]
    pub fn without_rejected(&self, rejected: &[String]) -> Self {
        if rejected.is_empty() {
            return self.clone();
        }
        let set: HashSet<&str> = rejected.iter().map(String::as_str).collect();
        let kept: BTreeMap<String, String> = self
            .raw_dictionary
            .iter()
            .filter(|(from, to)| !set.contains(format!("{from}→{to}").as_str()) && !set.contains(format!("{}→{}", from.to_lowercase(), to.to_lowercase()).as_str()))
            .map(|(a, b)| (a.clone(), b.clone()))
            .collect();
        Self { dict: FoldedDict::new(&kept), raw_dictionary: kept, phrases: self.phrases.clone(), misroutes: self.misroutes.clone() }
    }
}

// ---- the output shapes --------------------------------------------------------------------------

/// Every department's score, in the order the page lists them.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Scores(pub Vec<(String, f64)>);

impl Serialize for Scores {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        struct Num(f64);
        impl Serialize for Num {
            fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
                ser_num(&self.0, s)
            }
        }
        let mut m = s.serialize_map(Some(self.0.len()))?;
        for (k, v) in &self.0 {
            m.serialize_entry(k, &Num(*v))?;
        }
        m.end()
    }
}

/// What the pure pipeline knows about one message (the page's `Gate`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gate {
    pub source: String,
    pub raw: String,
    pub corrected: String,
    pub fixes: Vec<Fix>,
    pub dept: Option<String>,
    pub used_dept: String,
    #[serde(serialize_with = "ser_num")]
    pub score: f64,
    #[serde(serialize_with = "ser_num")]
    pub margin: f64,
    pub why: Vec<String>,
    pub route: Option<String>,
    pub mode: Option<String>,
    pub agent: Option<String>,
    pub lane: Option<String>,
    pub skills: Vec<String>,
    pub repo: Option<String>,
    pub work_repo: Option<String>,
    pub repo_named: Option<String>,
    pub formula: Option<String>,
    pub sub: Option<String>,
    pub loose: bool,
    pub act: bool,
    pub scores: Scores,
}

/// A skill the text names.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SkillMatch {
    pub id: String,
    pub name: String,
    #[serde(serialize_with = "ser_num")]
    pub score: f64,
    /// `[start, end)` in UTF-16 units of the original text.
    pub spans: Vec<[usize; 2]>,
}

/// What `run_gate` is asked.
#[derive(Debug, Clone)]
pub struct GateInput<'a> {
    pub raw: &'a str,
    pub source: &'a str,
    pub selected_dept: &'a str,
    pub repo: Option<&'a str>,
    pub hidden: &'a [String],
}

// ---- the categories -----------------------------------------------------------------------------

/// A piece of information a category needs.
#[derive(Debug, Clone)]
pub struct Require {
    pub id: String,
    pub label_en: String,
    pub label_ar: Option<String>,
    /// The folded words of every `any` term.
    any: Vec<Vec<String>>,
    pub context_repo: bool,
    /// Ready-made values to offer, English and Arabic (`options` in the file; absent is fine).
    pub options: Option<(Vec<String>, Vec<String>)>,
}

/// One task category.
#[derive(Debug, Clone)]
pub struct Category {
    pub id: String,
    version: f64,
    /// Each trigger as folded words and the words joined; the ones that fold to nothing are dropped.
    triggers: Vec<(Vec<String>, String)>,
    pub requires: Vec<Require>,
}

/// The category file with every part present.
#[derive(Debug, Clone, Default)]
pub struct Categories {
    fallback: Option<String>,
    pub categories: Vec<Category>,
}

fn strings(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array).map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_owned)).collect()).unwrap_or_default()
}

fn sane_require(r: &Value) -> Option<Require> {
    let id = r.get("id")?.as_str().filter(|s| !s.is_empty())?;
    let label = r.get("label");
    let any = r.get("any").filter(|a| a.is_object()).map(|a| strings(a.get("en")).into_iter().chain(strings(a.get("ar"))).map(|t| words_of(&t)).collect()).unwrap_or_default();
    let options = r.get("options").filter(|o| o.is_object()).map(|o| (strings(o.get("en")), strings(o.get("ar"))));
    Some(Require {
        id: id.to_owned(),
        label_en: label.and_then(|l| l.get("en")).and_then(Value::as_str).unwrap_or(id).to_owned(),
        label_ar: label.and_then(|l| l.get("ar")).and_then(Value::as_str).map(str::to_owned),
        any,
        context_repo: r.get("context").and_then(Value::as_str) == Some("repo"),
        options,
    })
}

/// The category file with every part present, whatever it held. Entries without an id are dropped.
#[must_use]
pub fn sane_categories(raw: &Value) -> Categories {
    let mut categories = Vec::new();
    for c in raw.get("categories").and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default() {
        let Some(id) = c.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()) else { continue };
        let triggers = strings(c.get("triggers").and_then(|t| t.get("en")))
            .into_iter()
            .chain(strings(c.get("triggers").and_then(|t| t.get("ar"))))
            .map(|t| words_of(&t))
            .filter(|w| !w.is_empty())
            .map(|w| {
                let key = w.join(" ");
                (w, key)
            })
            .collect();
        categories.push(Category {
            id: id.to_owned(),
            version: c.get("version").and_then(Value::as_f64).unwrap_or(1.0),
            triggers,
            requires: c.get("requires").and_then(Value::as_array).map(|a| a.iter().filter_map(sane_require).collect()).unwrap_or_default(),
        });
    }
    Categories { fallback: raw.get("fallback").and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_owned), categories }
}

/// The category the words name: the one with the most distinct triggers found; ties go to the longest trigger
/// (words, then characters), then the id. No hit gives the file's fallback, else none.
#[must_use]
pub fn classify<'a>(f: &Folded, file: &'a Categories) -> Option<&'a Category> {
    struct Best<'a> {
        c: &'a Category,
        n: usize,
        words: usize,
        chars: usize,
    }
    let mut best: Option<Best<'a>> = None;
    for c in &file.categories {
        if file.fallback.as_deref() == Some(c.id.as_str()) {
            continue;
        }
        let mut seen: HashSet<&str> = HashSet::new();
        let (mut words, mut chars) = (0, 0);
        for (w, key) in &c.triggers {
            if seen.contains(key.as_str()) || !f.has(w) {
                continue;
            }
            seen.insert(key);
            let len = utf16_len(key);
            if w.len() > words || (w.len() == words && len > chars) {
                words = w.len();
                chars = len;
            }
        }
        if seen.is_empty() {
            continue;
        }
        let cand = Best { c, n: seen.len(), words, chars };
        let better = best.as_ref().is_none_or(|b| {
            cand.n.cmp(&b.n).then(cand.words.cmp(&b.words)).then(cand.chars.cmp(&b.chars)).then_with(|| cmp16(&b.c.id, &c.id)) == Ordering::Greater
        });
        if better {
            best = Some(cand);
        }
    }
    best.map(|b| b.c).or_else(|| file.categories.iter().find(|c| file.fallback.as_deref() == Some(c.id.as_str())))
}

/// The `requires` ids an attached file, folder, link or repo genuinely satisfies: it IS the thing to work on.
pub const ATTACHMENT_SATISFIES: [&str; 3] = ["where", "target", "data"];

/// One piece of information the task still needs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Missing {
    pub id: String,
    pub label: String,
}

/// What the category needs and the text (or the selected repo, or an attachment) does not give.
#[must_use]
pub fn missing_info(f: &Folded, cat: Option<&Category>, repo: Option<&str>, attachments: bool) -> Vec<Missing> {
    let Some(cat) = cat else { return Vec::new() };
    let mut out = Vec::new();
    for r in &cat.requires {
        if r.context_repo && repo.is_some_and(|r| !r.is_empty()) {
            continue;
        }
        if attachments && ATTACHMENT_SATISFIES.contains(&r.id.as_str()) {
            continue;
        }
        if r.any.iter().any(|w| f.has(w)) {
            continue;
        }
        out.push(Missing { id: r.id.clone(), label: r.label_en.clone() });
    }
    out
}

// ---- the task -----------------------------------------------------------------------------------

/// Where one fact of the task came from, and how sure it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TaskSource {
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<String>,
    pub authority: &'static str,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TaskDepartment {
    pub id: String,
    pub sub: Option<String>,
    pub by: &'static str,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TaskRepo {
    pub working: Option<String>,
    pub named: Option<String>,
    pub mismatch: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaskCategory {
    pub id: String,
    #[serde(serialize_with = "ser_num")]
    pub version: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TaskFormula {
    pub id: Option<String>,
    pub by: &'static str,
}

/// The versioned structured task behind one send (the page's `TaskSpec`).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaskSpec {
    pub version: u8,
    pub id: String,
    pub original: String,
    pub corrected: String,
    pub refined: Option<String>,
    pub sources: Vec<TaskSource>,
    pub department: TaskDepartment,
    pub repo: TaskRepo,
    pub category: Option<TaskCategory>,
    pub formula: TaskFormula,
    pub assumptions: Vec<String>,
    pub missing: Vec<Missing>,
    pub act: bool,
}

/// What `build_task` is told besides the gate.
#[derive(Debug, Clone, Default)]
pub struct TaskInput<'a> {
    pub id: &'a str,
    pub refined: Option<&'a str>,
    pub selected_dept: &'a str,
    pub attachments: &'a [String],
    /// `front` when the front layer rewrote the text; anything else is the refine.
    pub rewritten_by: Option<&'a str>,
}

// ---- the engine ---------------------------------------------------------------------------------

#[derive(Debug, Clone)]
struct FItem {
    id: String,
    name: String,
    /// Each term as written and as words; the ones that fold to nothing are dropped.
    terms: Vec<(String, Vec<String>)>,
}

#[derive(Debug, Clone)]
struct Trigger {
    dept: String,
    id: String,
    w: Vec<String>,
}

/// Packs, categories and catalog folded once. Cheap to share; a read only folds its own text.
#[derive(Debug, Clone, Default)]
pub struct Engine {
    packs: Vec<FPack>,
    known: HashSet<String>,
    /// Every formula trigger of every pack, the long phrases first.
    triggers: Vec<Trigger>,
    catalog: Vec<FItem>,
    /// The dependencies of `pack:<dept>`: the department's own kit.
    kits: HashMap<String, HashSet<String>>,
    categories: Categories,
}

static TRIGGERS_ON: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i-u:triggers on):?[\t\n\x0B\x0C\r \u{a0}\u{1680}\u{2000}-\u{200a}\u{2028}\u{2029}\u{202f}\u{205f}\u{3000}\u{feff}]*([^\n\r\u{2028}\u{2029}]+)$")
        .expect("the triggers pattern is valid")
});

/// The words a description lists after "Triggers on:" (the skills' frontmatter convention).
fn triggers_of(description: &str) -> Vec<String> {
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
        Self { packs, known, triggers, catalog: items, kits, categories: sane_categories(categories) }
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
        FVocab { raw_dictionary: v.dictionary.clone(), dict: FoldedDict::new(&v.dictionary), phrases, misroutes }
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

    /// Capture → correct → keywords → score → route. Deterministic; the same input gives the same gate.
    #[must_use]
    pub fn run_gate(&self, v: &FVocab, i: &GateInput<'_>) -> Gate {
        let corrected = correct(i.raw, &v.dict);
        let f = Folded::new(&corrected.text);
        let s = self.score_depts(&f, v);
        let used = s.dept.clone().unwrap_or_else(|| i.selected_dept.to_owned());
        let pack = self.pack(&used);
        let formula = pack.and_then(|p| match_formula(&f, p));
        let named = formula.and_then(|fm| fm.route.as_deref()).and_then(|r| pack.and_then(|p| p.routes.iter().find(|x| x.id == r)));
        let route = named.or_else(|| pick_route(&corrected.text, pack));
        let skills = self.match_skills(&corrected.text, &used, i.hidden).into_iter().take(3).map(|m| m.name).collect();
        let work_repo = i.repo.filter(|r| !r.is_empty()).map(str::to_owned);
        let sub = self.pick_sub(&f, &used, formula.map(|fm| fm.id.as_str()));
        let loose = js_words(&corrected.text).count() < PROBE_MIN_WORDS || s.dept.is_none();
        Gate {
            source: i.source.to_owned(),
            raw: i.raw.to_owned(),
            act: asks_to_act(&corrected.text),
            corrected: corrected.text,
            fixes: corrected.fixes,
            dept: s.dept,
            used_dept: used,
            score: s.score,
            margin: s.margin,
            why: s.why,
            route: route.map(|r| r.id.clone()),
            mode: route.and_then(|r| r.mode.clone()),
            agent: route.and_then(|r| r.agent.clone()).or_else(|| pack.and_then(|p| p.lead.clone())),
            lane: route.and_then(|r| r.lane.clone()),
            skills,
            repo: repo_of(&f, pack, i.repo),
            work_repo,
            repo_named: repo_of(&f, pack, None),
            formula: formula.map(|fm| fm.id.clone()),
            sub,
            loose,
            scores: s.scores,
        }
    }

    /// The structured task of one send, from the gate's result.
    #[must_use]
    pub fn build_task(&self, gate: &Gate, input: &TaskInput<'_>) -> TaskSpec {
        let folded = Folded::new(&gate.corrected);
        let cat = classify(&folded, &self.categories);
        let work = gate.work_repo.clone();
        let named = gate.repo_named.clone();
        let mismatch = matches!((&work, &named), (Some(working), Some(other)) if other != working);
        let mut assumptions = Vec::new();
        if gate.dept.is_none() {
            assumptions.push(format!("{HAND_PICKED}{}, the one picked by hand, because the words did not decide", gate.used_dept));
        }
        if work.is_none() && named.is_none() {
            assumptions.push("No repository is selected".to_owned());
        }
        if mismatch {
            assumptions.push(format!("The text mentions {}, but the working repository is {}", named.as_deref().unwrap_or_default(), work.as_deref().unwrap_or_default()));
        }
        let refined = input.refined.filter(|r| !r.is_empty());
        let brief = input.rewritten_by == Some("front");
        if refined.is_some() {
            assumptions.push(if brief { "The request was rewritten into a brief by the front layer before it was sent" } else { "The request was rewritten by refine before it was sent" }.to_owned());
        }
        let src = |kind: &str, value: Option<&str>, authority| TaskSource { kind: kind.to_owned(), value: value.map(str::to_owned), authority };
        let mut sources = vec![src(&gate.source, None, "explicit"), src("department", Some(&gate.used_dept), if gate.dept.is_none() { "selected" } else { "inferred" })];
        if let Some(working) = &work {
            sources.push(src("repo", Some(working), "selected"));
        }
        if let Some(other) = &named {
            sources.push(src("repo-mention", Some(other), "inferred"));
        }
        if let Some(formula) = &gate.formula {
            sources.push(src("formula", Some(formula), "inferred"));
        }
        if refined.is_some() {
            sources.push(src(if brief { "brief" } else { "refine" }, None, "inferred"));
        }
        for title in input.attachments {
            sources.push(src("attachment", Some(title), "provided"));
        }
        let repo = work.clone().or_else(|| named.clone());
        TaskSpec {
            version: 1,
            id: input.id.to_owned(),
            original: gate.raw.clone(),
            corrected: gate.corrected.clone(),
            refined: input.refined.map(str::to_owned),
            sources,
            department: TaskDepartment { id: gate.used_dept.clone(), sub: gate.sub.clone(), by: if gate.dept.is_none() { "selected" } else { "words" } },
            repo: TaskRepo { working: work, named, mismatch },
            category: cat.map(|c| TaskCategory { id: c.id.clone(), version: c.version }),
            formula: TaskFormula { id: gate.formula.clone(), by: if gate.formula.is_some() { "department" } else { "pack" } },
            assumptions,
            missing: missing_info(&folded, cat, repo.as_deref(), !input.attachments.is_empty()),
            act: gate.act,
        }
    }

    /// The sub-department of `dept` the text points at: the one with the most points (a keyword hit is 3, the matched
    /// formula belonging to it 3). None when nothing hits, or when two tie.
    fn pick_sub(&self, f: &Folded, dept: &str, formula: Option<&str>) -> Option<String> {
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
    fn sub_hits(&self, f: &Folded) -> Vec<SubHit> {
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

    /// Which department the words point at. A pack keyword is worth 3, a skill or agent of its items 2, a repo 1;
    /// learned phrases add their weight; misroutes subtract. The pick needs a score of at least 2 and a lead of
    /// at least 1, otherwise `dept` is none and the person's own choice stands.
    fn score_depts(&self, f: &Folded, v: &FVocab) -> DeptScore {
        let mut t = Tally::default();
        self.score_words(f, &mut t);
        // A sub-department's word routes to its parent at the keyword weight.
        for h in self.sub_hits(f).iter().filter(|h| !h.parent) {
            t.add(&h.dept, KEYWORD_POINTS, format!("sub:{}:{}", h.sub, h.term));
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

struct DeptScore {
    dept: Option<String>,
    score: f64,
    margin: f64,
    why: Vec<String>,
    scores: Scores,
}

#[derive(Clone, Copy)]
struct Span {
    at: usize,
    len: usize,
}

fn span_of(f: &Folded, w: &[String]) -> Vec<Span> {
    f.find(w).into_iter().map(|at| Span { at, len: w.len() }).collect()
}

struct SubHit {
    dept: String,
    sub: String,
    term: String,
    key: String,
    parent: bool,
}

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
fn match_formula<'a>(f: &Folded, pack: &'a FPack) -> Option<&'a FFormula> {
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

/// The pack's default route; `do` (or its first working route) when the text asks to act now.
fn pick_route<'a>(text: &str, pack: Option<&'a FPack>) -> Option<&'a Route> {
    let pack = pack.filter(|p| !p.routes.is_empty())?;
    let by_id = |id: Option<&str>| id.and_then(|id| pack.routes.iter().find(|r| r.id == id));
    if asks_to_act(text) {
        return by_id(Some("do")).or_else(|| pack.routes.iter().find(|r| r.mode.as_deref() != Some("plan"))).or_else(|| by_id(pack.default_route.as_deref())).or_else(|| pack.routes.first());
    }
    by_id(pack.default_route.as_deref()).or_else(|| pack.routes.first())
}

/// A repo of the pack the text names, else the repo already selected.
fn repo_of(f: &Folded, pack: Option<&FPack>, selected: Option<&str>) -> Option<String> {
    if let Some(p) = pack {
        for (r, w) in &p.repos {
            if f.has(w) {
                return Some(r.clone());
            }
        }
    }
    selected.filter(|s| !s.is_empty()).map(str::to_owned)
}

#[cfg(test)]
#[allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right
mod unit {
    use super::*;

    #[test]
    fn spans_merge_when_they_touch() {
        assert_eq!(merge_spans(vec![[5, 8], [0, 3], [3, 4], [7, 9]]), vec![[0, 4], [5, 9]]);
    }

    #[test]
    fn triggers_follow_the_last_line() {
        assert_eq!(triggers_of("Edit video. Triggers on: make a reel, add captions، قص"), ["make a reel", "add captions", "قص"]);
        assert!(triggers_of("no list here").is_empty());
        assert!(triggers_of("Triggers on: a\nb").is_empty());
    }
}
