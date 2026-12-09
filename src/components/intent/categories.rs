use std::{cmp::Ordering, collections::HashSet};

use serde::Serialize;
use serde_json::Value;

use super::fold::{Folded, cmp16, utf16_len, words_of};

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
    pub(super) version: f64,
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
