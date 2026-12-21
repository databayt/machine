use std::{collections::{BTreeMap, HashMap}, fmt, path::Path};

use serde::{Deserialize, Deserializer, de::Visitor};
use serde_json::Value;

use super::{fold::words_of, kinds::{Choice, Label, Pick, Seen, Slot}};
use crate::pack;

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

/// "the number of students the school has", "the amount that arrived": a figure, not a name that carries one ("the issue number").
fn asks_for_a_number(ask: &str) -> bool {
    let ask = ask.to_lowercase();
    ["the number of ", "how many ", "the amount "].iter().any(|s| ask.starts_with(s))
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
        number: ask.as_deref().is_some_and(asks_for_a_number),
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
    pack::formula_files(kun, dept)
        .into_iter()
        .filter_map(|(p, _)| std::fs::read_to_string(p).ok())
        .filter_map(|raw| parse_slots(&raw))
        .filter(|(id, _)| pack::valid_name(id))
        .collect()
}

// ---- which are filled ----------------------------------------------------------------------------
pub(super) fn slot_of_require(r: &super::read::Require) -> Slot {
    Slot { id: r.id.clone(), required: true, label: Label { en: r.label_en.clone(), ar: r.label_ar.clone().unwrap_or_else(|| r.label_en.clone()) }, choices: Vec::new(), default: None, default_by_repo: BTreeMap::new(), context: false, number: false }
}
