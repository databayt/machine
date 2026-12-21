//! intent — the details a request still needs: the matched formula's slots (or, with no formula, the category's
//! requirements), which are filled, what to ask next, and whether the request is ready.
//!
//! Formula slots are read from the header of `departments/<dept>/formulas/*.md`. `gate::formulas_of` drops them, and
//! `serde_json` keeps object keys sorted, so the header's `slots` object is read again here in the order it was written.

use super::{fold::words_of, formulas::slot_of_require, read::{Categories, Category, Missing}};

pub use super::kinds::{Choice, Kind, Label, Next, Outcome, Pick, Seen, Slot, kind_of, options_of};
pub use super::formulas::{Formula, formula_slots_in, parse_slots};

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

/// Whether the text holds a figure, in either digits: "300", "1,200", "٣٠٠".
fn has_number(seen: &Seen<'_>) -> bool {
    let figure = |w: &String| w.chars().any(char::is_numeric) && w.chars().all(|c| c.is_numeric() || ".,٫٬".contains(c));
    seen.corrected.toks.iter().any(figure)
}

/// What is filled and what to ask next.
///
/// A matched formula (`formula` is its slots) uses its own slots, required ones first and then the optional ones, each
/// group in the order written; with no formula the category's requirements are the slots. A slot is filled when:
/// a pick for it is still in the text; it asks for a number and the text holds one; a choice slot's text holds one of its values or Arabic labels; or, for the first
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
        let spoken = free && std::mem::take(&mut spare);
        let answered = spoken || (s.number && has_number(seen));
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
