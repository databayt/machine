use std::collections::{BTreeMap, HashMap, HashSet};

use super::{fold::{FoldedDict, words_of}, inputs::{Pack, Route, Terms}};

// ---- folded forms -------------------------------------------------------------------------------

/// A term of a pack: as written (the reasons quote it), as words, and the words joined.
#[derive(Debug, Clone)]
pub(super) struct Term {
    pub(super) raw: String,
    pub(super) words: Vec<String>,
    pub(super) key: String,
}

impl Term {
    pub(super) fn new(raw: &str) -> Self {
        let words = words_of(raw);
        Self { raw: raw.to_owned(), key: words.join(" "), words }
    }
}

fn terms_of(t: &Terms) -> Vec<Term> {
    t.all().map(|s| Term::new(s)).collect()
}

#[derive(Debug, Clone)]
pub(super) struct FFormula {
    pub(super) id: String,
    pub(super) route: Option<String>,
    /// The trigger phrases that fold to something, English then Arabic.
    pub(super) triggers: Vec<Vec<String>>,
}

#[derive(Debug, Clone)]
pub(super) struct FSub {
    pub(super) name: String,
    /// The name, then the keywords; a door sub's name is not a term, its keywords are.
    pub(super) terms: Vec<Term>,
    pub(super) formulas: Vec<String>,
    /// The name and Arabic title of a door sub as folded words joined (its addresses); empty for any other sub.
    pub(super) addresses: Vec<String>,
}

/// A pack with every term folded.
#[derive(Debug, Clone)]
pub struct FPack {
    pub department: String,
    pub(super) keywords: Vec<Term>,
    pub(super) items: Vec<(String, String, Vec<String>)>,
    pub(super) repos: Vec<(String, Vec<String>)>,
    pub(super) routes: Vec<Route>,
    pub(super) default_route: Option<String>,
    pub(super) lead: Option<String>,
    pub(super) formulas: Vec<FFormula>,
    pub(super) subs: Vec<FSub>,
}

impl FPack {
    pub(super) fn new(p: &Pack) -> Self {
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
                .map(|s| {
                    let door = s.word.as_deref() == Some("door");
                    let name = (!door).then(|| Term::new(&s.name));
                    let addresses = if door { [Some(s.name.as_str()), s.title_ar.as_deref()].into_iter().flatten().map(|a| words_of(a).join(" ")).filter(|k| !k.is_empty()).collect() } else { Vec::new() };
                    FSub { name: s.name.clone(), terms: name.into_iter().chain(s.keywords.all().map(|k| Term::new(k))).collect(), formulas: s.formulas.clone(), addresses }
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
pub(super) struct FPhrase {
    pub(super) raw: String,
    pub(super) dept: String,
    pub(super) weight: f64,
    pub(super) words: Vec<String>,
}

#[derive(Debug, Clone)]
pub(super) struct FMisroute {
    pub(super) raw: String,
    pub(super) from: String,
    pub(super) words: Vec<String>,
}

/// The learned vocabulary folded against the packs it may score.
#[derive(Debug, Clone, Default)]
pub struct FVocab {
    pub(super) raw_dictionary: BTreeMap<String, String>,
    pub(super) dict: FoldedDict,
    /// Known departments only, finite weights only, the longest phrase first.
    pub(super) phrases: Vec<FPhrase>,
    pub(super) misroutes: Vec<FMisroute>,
    /// Whole messages this person moved to a department, folded.
    pub taught: Taught,
}

/// A message's folded words and the department it belongs to.
pub type Taught = HashMap<Vec<String>, String>;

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
        Self { dict: FoldedDict::new(&kept), raw_dictionary: kept, phrases: self.phrases.clone(), misroutes: self.misroutes.clone(), taught: self.taught.clone() }
    }
}
