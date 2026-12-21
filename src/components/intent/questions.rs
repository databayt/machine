//! intent — the questions of a request composed from taps: the details a formula still misses, asked in the chat with
//! real choices and no model. The page says what it knows (the department, the formula, what is set, what the station
//! could not fill, what the person touched); this says what to ask. The slots, their kinds and the options are the ones
//! of `read` and `options` (`slots.rs`, `options.rs`); nothing here logs a value, an option or a name.
//!
//! A value is what `station fill --set slot=value` takes, and the station takes it as it is (it never matches a
//! choice by its label): for a formula's choice that is the stored choice (`choice[i]`, English), whatever language the
//! label is shown in.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::{
    Index, IntentError,
    config::{LIST_MAX, WORD_MAX},
    fold::Folded,
    options::{self, Sources},
    slots::{Kind, Label, Seen, Slot, kind_of, options_of},
};
use crate::pack::valid_name;

/// The most questions one answer carries, and the most when nothing required is open.
const MAX_QUESTIONS: usize = 4;
const MAX_OPTIONAL: usize = 3;
/// The Wizard's own most choices of a question.
const MAX_CHOICES: usize = 4;
const KEYS_MAX: usize = 64;

/// What the page knows (camelCase, single words).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct QuestionsRequest {
    pub department: String,
    pub formula: String,
    pub repo: Option<String>,
    /// Slot to value, as the person chose.
    pub set: BTreeMap<String, String>,
    /// The slots the station could not fill.
    pub missing: Vec<String>,
    /// The slots the person touched: an optional one is not asked again (a required one that is still empty is).
    pub touched: Vec<String>,
    /// `en` or `ar`: the language of the labels.
    pub lang: String,
}

impl QuestionsRequest {
    pub(super) fn check(&self) -> Result<(), IntentError> {
        if !matches!(self.lang.as_str(), "en" | "ar") {
            return Err(IntentError::Invalid("the language is en or ar"));
        }
        if !valid_name(&self.department) || !valid_name(&self.formula) {
            return Err(IntentError::Invalid("a name is not valid"));
        }
        if self.repo.as_ref().is_some_and(|r| r.len() > WORD_MAX) {
            return Err(IntentError::Invalid("a field is too long"));
        }
        let keys_ok = |v: &[String]| v.len() <= LIST_MAX.min(KEYS_MAX) && v.iter().all(|k| valid_name(k));
        if !keys_ok(&self.missing) || !keys_ok(&self.touched) || self.set.len() > KEYS_MAX || !self.set.keys().all(|k| valid_name(k)) {
            return Err(IntentError::Invalid("a list is too long, or a slot name is not valid"));
        }
        if self.set.values().any(|v| v.len() > WORD_MAX) {
            return Err(IntentError::Invalid("a value is too long"));
        }
        Ok(())
    }
}

impl Questions {
    /// A required detail that has a list, whose list came back empty: its cache is still warming.
    #[must_use]
    pub fn cold(&self) -> bool {
        self.questions.iter().any(|q| q.required && q.options.is_empty() && matches!(q.kind, "place" | "page" | "school"))
    }
}

/// One choice: `value` goes to `--set slot=value`, `label` is shown.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Choice {
    pub value: String,
    pub label: String,
}

/// One question.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Question {
    pub slot: String,
    pub label: Label,
    pub kind: &'static str,
    pub required: bool,
    /// Empty for free text, and while the source of a list is still warming.
    pub options: Vec<Choice>,
    /// The value now in effect for an optional detail; always one of `options`.
    pub default: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Questions {
    /// The formula is known and no required detail is open.
    pub ready: bool,
    pub questions: Vec<Question>,
}

impl Index {
    /// The questions for what the page knows, with the sources `sources` gives for a slot's kind and the repository in play.
    ///
    /// # Errors
    /// When an input is invalid or over its limit.
    pub fn questions_with(&self, req: &QuestionsRequest, sources: impl Fn(Kind) -> Sources) -> Result<Questions, IntentError> {
        req.check()?;
        let Some(formula) = self.formulas.get(&req.department).and_then(|f| f.get(&req.formula)) else {
            return Ok(Questions { ready: false, questions: Vec::new() });
        };
        let set_value = |id: &str| req.set.get(id).map(|v| v.trim()).filter(|v| !v.is_empty());
        let open = |s: &Slot| s.required && !s.context && req.missing.contains(&s.id) && set_value(&s.id).is_none();
        let required_open = formula.slots.iter().filter(|s| open(s)).count();
        let asked = |s: &Slot| !req.touched.contains(&s.id);
        let cap = if required_open > 0 { MAX_QUESTIONS } else { MAX_OPTIONAL };
        let mut questions: Vec<Question> = Vec::new();
        for s in formula.slots.iter().filter(|s| open(s)) {
            questions.push(self.question_of(s, req, &sources, set_value(&s.id)));
        }
        // An optional detail is asked only with a real list of choices to pick from.
        for s in formula.slots.iter().filter(|s| !s.required && !s.context && asked(s)) {
            let q = self.question_of(s, req, &sources, set_value(&s.id));
            if q.options.len() > 1 {
                questions.push(q);
            }
        }
        questions.truncate(cap);
        Ok(Questions { ready: required_open == 0, questions })
    }

    fn question_of(&self, s: &Slot, req: &QuestionsRequest, sources: &impl Fn(Kind) -> Sources, set: Option<&str>) -> Question {
        let cats = self.engine.categories();
        let kind = kind_of(&s.id, Some(s), cats);
        let ar = req.lang == "ar";
        let nothing = Folded::new("");
        let seen = Seen { text: "", raw: &nothing, corrected: &nothing };
        let query = options::Query { id: &s.id, slot: Some(s), kind, cats, category: None, typed: "", seen: &seen };
        let mut options: Vec<Choice> = options::build_n(&query, &sources(kind), usize::MAX)
            .into_iter()
            .map(|o| {
                let label = match kind {
                    // The value of a formula's choice is the stored one; the label is the language asked.
                    Kind::Choice if ar => s.choices.iter().find(|c| c.en == o.value).and_then(|c| c.ar.clone()),
                    Kind::List if ar => options_of(&s.id, None, cats).and_then(|(en, arl)| arl.get(en.iter().position(|v| *v == o.value)?).cloned()),
                    _ => None,
                };
                Choice { label: label.unwrap_or_else(|| o.label.clone()), value: o.value }
            })
            .collect();
        let default = if s.required {
            None
        } else {
            let station = req.repo.as_ref().and_then(|r| s.default_by_repo.get(r)).or(s.default.as_ref()).cloned().or_else(|| s.choices.first().map(|c| c.en.clone()));
            set.map(str::to_owned).or(station).filter(|d| options.iter().any(|o| o.value == *d))
        };
        // The value in effect is always among the choices shown, even when it sits past the last one.
        if let Some(at) = default.as_ref().and_then(|d| options.iter().position(|o| o.value == *d)).filter(|at| *at >= MAX_CHOICES) {
            options.swap(MAX_CHOICES - 1, at);
        }
        options.truncate(MAX_CHOICES);
        Question { slot: s.id.clone(), label: s.label.clone(), kind: kind.as_str(), required: s.required, options, default }
    }
}
