//! intent — the details a request still needs: the matched formula's slots (or, with no formula, the category's
//! requirements), which are filled, what to ask next, and whether the request is ready.
//!
//! Formula slots are read from the header of `departments/<dept>/formulas/*.md`. `gate::formulas_of` drops them, and
//! `serde_json` keeps object keys sorted, so the header's `slots` object is read again here in the order it was written.

use std::{
    collections::{BTreeMap, HashMap},
    fmt,
    path::Path,
};

use serde::{Deserialize, Deserializer, Serialize, de::Visitor};
use serde_json::Value;

use super::{
    fold::{Folded, words_of},
    read::{Categories, Category, Missing},
};
use crate::pack;

/// One chosen value for a slot (`insert` puts these words in the text, so they must still be there to count).
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Pick {
    #[serde(default)]
    pub slot: String,
    #[serde(default)]
    pub value: String,
}

/// A label in both languages.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Label {
    pub en: String,
    pub ar: String,
}

/// One value a slot may take, with its Arabic label when the formula has one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Choice {
    pub en: String,
    pub ar: Option<String>,
}

/// What kind of answer a slot takes, which decides where its options come from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// `where`, `target`, `repo`: a repository, or a page of the one in play.
    Place,
    /// `page`: a route of the repository in play.
    Page,
    /// `school`: an open company of the sales pipeline.
    School,
    /// A list the formula gives (`choice`).
    Choice,
    /// A list the category gives (`options`).
    List,
    /// Free text: nothing to offer.
    Text,
}

impl Kind {
    /// The name the page reads.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Place => "place",
            Self::Page => "page",
            Self::School => "school",
            Self::Choice => "choice",
            Self::List => "list",
            Self::Text => "text",
        }
    }
}

/// One detail a request may carry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Slot {
    pub id: String,
    pub required: bool,
    pub label: Label,
    pub choices: Vec<Choice>,
    /// The value the station takes when nothing is set (`default`), and the one for a repository (`default_by_repo`).
    pub default: Option<String>,
    pub default_by_repo: BTreeMap<String, String>,
    /// The app fills it from its own context (`context`): never asked.
    pub context: bool,
}

/// What to ask next, as the page reads it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Next {
    pub id: String,
    pub label: Label,
    pub required: bool,
    pub kind: &'static str,
}

/// The state of a request's slots.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Outcome {
    pub next: Option<Next>,
    /// The ids of the slots that are filled.
    pub filled: Vec<String>,
    /// No required slot is open.
    pub ready: bool,
}

/// The text as it was typed and as it was corrected: a word in either counts as said.
#[derive(Debug, Clone, Copy)]
pub struct Seen<'a> {
    pub raw: &'a Folded,
    pub corrected: &'a Folded,
}

impl Seen<'_> {
    /// Whether the words are in the text. No words (a value that folds to nothing) are never found.
    #[must_use]
    pub fn has(&self, words: &[String]) -> bool {
        !words.is_empty() && (self.corrected.has(words) || self.raw.has(words))
    }
}

/// The kind of a slot: its own list, else what its name says, else a list some category gives for it.
#[must_use]
pub fn kind_of(id: &str, slot: Option<&Slot>, cats: &Categories) -> Kind {
    if slot.is_some_and(|s| !s.choices.is_empty()) {
        return Kind::Choice;
    }
    match id {
        "where" | "target" | "repo" => Kind::Place,
        "page" => Kind::Page,
        "school" => Kind::School,
        _ if options_of(id, None, cats).is_some() => Kind::List,
        _ => Kind::Text,
    }
}

/// The ready-made values a category lists for a requirement, English and Arabic. The matched category is read first.
#[must_use]
pub fn options_of<'a>(id: &str, prefer: Option<&'a Category>, cats: &'a Categories) -> Option<&'a (Vec<String>, Vec<String>)> {
    prefer
        .into_iter()
        .chain(&cats.categories)
        .flat_map(|c| &c.requires)
        .find(|r| r.id == id && r.options.as_ref().is_some_and(|o| !o.0.is_empty()))
        .and_then(|r| r.options.as_ref())
}

// ---- reading the formulas ------------------------------------------------------------------------

/// The pairs of a JSON object, in the order they were written.
fn ordered<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<(String, Value)>, D::Error> {
    struct V;
    impl<'de> Visitor<'de> for V {
        type Value = Vec<(String, Value)>;
        fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
            f.write_str("an object")
        }
        fn visit_map<A: serde::de::MapAccess<'de>>(self, mut m: A) -> Result<Self::Value, A::Error> {
            let mut out = Vec::new();
            while let Some(kv) = m.next_entry::<String, Value>()? {
                out.push(kv);
            }
            Ok(out)
        }
        fn visit_unit<E>(self) -> Result<Self::Value, E> {
            Ok(Vec::new())
        }
    }
    d.deserialize_any(V)
}

#[derive(Deserialize)]
struct Header {
    #[serde(default, deserialize_with = "ordered")]
    slots: Vec<(String, Value)>,
}

fn text_of(v: &Value) -> Option<String> {
    v.as_str().map(str::trim).filter(|s| !s.is_empty()).map(str::to_owned)
}

fn label_of(v: &Value, id: &str, ask: Option<&str>) -> Label {
    let q = |k: &str| v.get("q").and_then(|q| q.get(k)).and_then(text_of);
    let en = q("en").or_else(|| ask.map(str::to_owned)).unwrap_or_else(|| id.replace('_', " "));
    let ar = q("ar").unwrap_or_else(|| en.clone());
    Label { en, ar }
}

/// One slot of a formula header. Required: it has `ask` and neither `default` nor `context`. Optional: it has a
/// `choice` list of two or more (one value is no choice). Anything else is computed from other slots or files and is never offered (None).
fn slot_of(id: &str, v: &Value) -> Option<Slot> {
    // A record's id is looked up, not typed from memory: asking for it in the box helps nobody.
    if id.ends_with("_id") {
        return None;
    }
    let ask = v.get("ask").and_then(text_of);
    let present = |k: &str| v.get(k).is_some_and(|x| !x.is_null());
    let ar = v.get("choice_ar").and_then(Value::as_array);
    let choices: Vec<Choice> = v
        .get("choice")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .enumerate()
                .filter_map(|(i, c)| {
                    Some(Choice { en: text_of(c)?, ar: ar.and_then(|ar| ar.get(i)).and_then(text_of) })
                })
                .collect()
        })
        .unwrap_or_default();
    let required = ask.is_some() && !present("default") && !present("context");
    let default = v.get("default").and_then(|d| d.as_str().map(str::to_owned).or_else(|| d.is_number().then(|| d.to_string())));
    let default_by_repo = v
        .get("default_by_repo")
        .and_then(Value::as_object)
        .map(|o| o.iter().filter_map(|(k, d)| Some((k.clone(), d.as_str()?.to_owned()))).collect())
        .unwrap_or_default();
    (required || choices.len() > 1).then(|| Slot {
        id: id.to_owned(),
        required,
        label: label_of(v, id, ask.as_deref()),
        choices,
        default,
        default_by_repo,
        context: present("context"),
    })
}

/// What the engine keeps of a formula: its askable slots, and the repository it defaults to (for the pages to offer).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Formula {
    pub slots: Vec<Slot>,
    pub repo: Option<String>,
    /// The folded words of its trigger phrases, both languages.
    pub triggers: Vec<Vec<String>>,
}

/// Words said beyond the formula's own phrase before they count as the answer to its first free-text slot.
const SAID_WORDS: usize = 2;

impl Formula {
    /// Whether the text goes on past the phrase that named the formula ("write a post | about exams"). The words of a
    /// standing pick, and the one that leads to it ("in /login"), answer their own slot and are not counted.
    #[must_use]
    pub fn goes_on(&self, seen: &Seen<'_>, picks: &[Pick]) -> bool {
        let phrase = self.triggers.iter().filter(|w| seen.has(w)).map(Vec::len).max().unwrap_or(0);
        let said = seen.corrected;
        let spent: usize = picks
            .iter()
            .filter_map(|p| {
                let w = words_of(&p.value);
                let at = *said.find(&w).first()?;
                Some(w.len() + usize::from(at > 0 && super::options::is_lead(&said.toks[at - 1])))
            })
            .sum();
        phrase > 0 && said.toks.len() >= phrase + spent + SAID_WORDS
    }
}

/// The askable slots of one formula file, in the order written; none when the file is not a formula.
#[must_use]
pub fn parse_slots(raw: &str) -> Option<(String, Formula)> {
    let header = pack::formula_header(raw)?;
    let id = header.get("id")?.as_str()?.trim().to_owned();
    let rest = raw.strip_prefix("---")?.trim_start_matches(['\r', '\n']);
    let end = rest.find("\n---")?;
    let h: Header = serde_json::from_str(&rest[..end]).ok()?;
    let repo = h.slots.iter().find(|(k, _)| k == "repo").and_then(|(_, v)| v.get("default")).and_then(text_of);
    let triggers = ["en", "ar"]
        .iter()
        .filter_map(|l| header.get("triggers")?.get(l)?.as_array())
        .flatten()
        .filter_map(Value::as_str)
        .map(words_of)
        .filter(|w| !w.is_empty())
        .collect();
    Some((id, Formula { slots: h.slots.iter().filter_map(|(k, v)| slot_of(k, v)).collect(), repo, triggers }))
}

/// The slots of every formula of a department, by formula id. A folder that cannot be read gives none.
#[must_use]
pub fn formula_slots_in(kun: &Path, dept: &str) -> HashMap<String, Formula> {
    let Ok(rd) = std::fs::read_dir(kun.join("departments").join(dept).join("formulas")) else {
        return HashMap::new();
    };
    rd.filter_map(Result::ok)
        .filter(|e| e.path().extension().is_some_and(|x| x == "md"))
        .filter_map(|e| std::fs::read_to_string(e.path()).ok())
        .filter_map(|raw| parse_slots(&raw))
        .filter(|(id, _)| pack::valid_name(id))
        .collect()
}

// ---- which are filled ----------------------------------------------------------------------------

fn slot_of_require(r: &super::read::Require) -> Slot {
    Slot { id: r.id.clone(), required: true, label: Label { en: r.label_en.clone(), ar: r.label_ar.clone().unwrap_or_else(|| r.label_en.clone()) }, choices: Vec::new(), default: None, default_by_repo: BTreeMap::new(), context: false }
}

/// The slot with this id: the matched formula's, else the matched category's requirement.
#[must_use]
pub fn lookup(id: &str, formula: Option<&[Slot]>, category: Option<&Category>) -> Option<Slot> {
    formula.and_then(|s| s.iter().find(|s| s.id == id).cloned()).or_else(|| category.and_then(|c| c.requires.iter().find(|r| r.id == id)).map(slot_of_require))
}

/// Whether a choice slot's text holds one of its values, in either language.
fn said(slot: &Slot, seen: &Seen<'_>) -> bool {
    slot.choices.iter().any(|c| seen.has(&words_of(&c.en)) || c.ar.as_deref().is_some_and(|a| seen.has(&words_of(a))))
}

/// Whether a pick fills the slot: it names it, and its words are still in the text.
#[must_use]
pub fn picked(id: &str, picks: &[Pick], seen: &Seen<'_>) -> bool {
    picks.iter().any(|p| p.slot == id && seen.has(&words_of(&p.value)))
}

/// What is filled and what to ask next.
///
/// A matched formula (`formula` is its slots) uses its own slots, required ones first and then the optional ones, each
/// group in the order written; with no formula the category's requirements are the slots. A slot is filled when:
/// a pick for it is still in the text; a choice slot's text holds one of its values or Arabic labels; or, for the first
/// free-text slot, which has no reliable word test, the text goes on past the formula's phrase ([`Formula::goes_on`]). The
/// category's own word test is not used for a formula: "page" in "fix the page" would pass for the symptom.
/// A slot in `skipped` stays open but is not asked.
#[must_use]
pub fn evaluate(formula: Option<&Formula>, cats: &Categories, category: Option<&Category>, missing: &[Missing], seen: &Seen<'_>, picks: &[Pick], skipped: &[String]) -> Outcome {
    let slots: Vec<Slot> = match formula {
        Some(f) => f.slots.iter().filter(|s| s.required).chain(f.slots.iter().filter(|s| !s.required)).cloned().collect(),
        None => category.map(|c| c.requires.iter().map(slot_of_require).collect()).unwrap_or_default(),
    };
    let is_filled = |s: &Slot| {
        picked(&s.id, picks, seen)
            || if formula.is_none() {
                !missing.iter().any(|m| m.id == s.id)
            } else {
                said(s, seen)
            }
    };
    let mut filled = Vec::new();
    let mut next: Option<Next> = None;
    let mut ready = true;
    // The words after the formula's phrase answer one free-text slot, the first: asking for what was just said is worse
    // than not asking.
    let mut spare = formula.is_some_and(|f| f.goes_on(seen, picks));
    for s in &slots {
        let free = formula.is_some() && s.required && kind_of(&s.id, Some(s), cats) == Kind::Text;
        let answered = free && std::mem::take(&mut spare);
        if answered || is_filled(s) {
            filled.push(s.id.clone());
            continue;
        }
        ready &= !s.required;
        if next.is_none() && !skipped.contains(&s.id) {
            next = Some(Next { id: s.id.clone(), label: s.label.clone(), required: s.required, kind: kind_of(&s.id, Some(s), cats).as_str() });
        }
    }
    Outcome { next, filled, ready }
}
