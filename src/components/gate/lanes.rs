//! Intent lanes: what kind of request a chat's first message is (ask, fix, write, ...), read offline from kun's table
//! `departments/_shared/intents.json`, and how the run is arranged for it. Pure: the table and the words come in.
//!
//! The "lane" a person sees is this one. `Gate.lane` and the ledger's `lane` are the route's engine lane, so here the field
//! is always `intent` or `intent_lane`.
//!
//! A lane only fills what is open. It never widens permission (a plan-mode run stays plan mode), and it never looks at the
//! data class. The model and effort it names go through `ask`, where the person's pick, the Settings pin and another agent
//! already win.

use serde::Serialize;
use serde_json::Value;

use super::{refs::already_formula, types::GatePack};
use crate::{
    intent::{
        fold::{Folded, words_of},
        read::{Gate, asks_to_plan},
    },
    pack::{Lanes, Route},
    settings::LaneModels,
};

/// One lane of the table, its triggers folded and its engine lane resolved.
#[derive(Debug, Clone, Default)]
pub struct Lane {
    pub id: String,
    en: String,
    ar: String,
    route: Option<String>,
    model: Option<String>,
    effort: Option<String>,
    departments: Vec<String>,
    triggers: Vec<Vec<String>>,
    pub flow: Vec<String>,
}

/// The table with every part present. Empty: there are no lanes.
#[derive(Debug, Clone, Default)]
pub struct LaneTable {
    clear_score: usize,
    clear_margin: usize,
    pub lanes: Vec<Lane>,
}

/// One lane as the page offers it for a department: its names, and what it would fill in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LaneChoice {
    pub id: String,
    pub en: String,
    pub ar: String,
    /// The lane's route when the department's pack has it, and that route's permission mode.
    pub route: Option<String>,
    pub mode: Option<String>,
    pub model: Option<String>,
    pub effort: Option<String>,
}

/// What the words of a message give one lane.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LaneScore {
    pub id: String,
    pub score: usize,
}

/// The lane of a first message, with every lane the person may change it to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct IntentLane {
    pub id: String,
    pub choices: Vec<LaneChoice>,
}

fn strings(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array).map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_owned)).collect()).unwrap_or_default()
}

fn text(v: Option<&Value>) -> Option<String> {
    v.and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_owned)
}

fn number(v: Option<&Value>, or: usize) -> usize {
    v.and_then(Value::as_u64).and_then(|n| usize::try_from(n).ok()).unwrap_or(or)
}

/// What stands before a request and says nothing of it, folded.
const BEFORE: &[&str] = &[
    "please", "pls", "hey", "hi", "hello", "ok", "okay", "so", "now", "then", "can", "could", "would", "will", "you", "we", "i", "need", "want", "to", "just", "kindly", "help", "me", "من", "فضلك", "لو", "سمحت", "ممكن",
    "يا", "جماعه", "هلا", "مرحبا", "السلام", "عليكم", "طيب", "نريد", "اريد", "ابغي", "نبغي", "نحتاج", "محتاج", "لنا", "لي",
];

/// The folded words, and where the request itself begins. An order to several people (ابحثوا) is read as one to one (ابحث).
fn opening(words: &str) -> (Folded, usize) {
    let mut found = Folded::new(words);
    let at = found.toks.iter().position(|t| !BEFORE.contains(&t.as_str())).unwrap_or(0);
    if let Some(one) = found.toks.get(at).and_then(|t| t.strip_suffix("وا")).filter(|t| t.chars().count() >= 3).map(str::to_owned) {
        let mut toks = found.toks.clone();
        toks[at] = one;
        found = Folded::new(&toks.join(" "));
    }
    // One word alone is no request yet: it opens nothing.
    let opens = if at + 1 < found.toks.len() { at } else { usize::MAX };
    (found, opens)
}

impl LaneTable {
    /// The table from its JSON and engine.json's lanes. A lane without an id is dropped; anything else missing is empty.
    #[must_use]
    pub fn parse(raw: &Value, engine: &Lanes) -> Self {
        let lanes = raw.get("lanes").and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default();
        let lanes = lanes
            .iter()
            .filter_map(|l| {
                let id = text(l.get("id"))?;
                let spec = l.get("engine").and_then(Value::as_str).and_then(|name| engine.get(name));
                let name = |lang: &str| text(l.get("name").and_then(|n| n.get(lang))).unwrap_or_else(|| id.clone());
                let triggers = l.get("triggers");
                Some(Lane {
                    en: name("en"),
                    ar: name("ar"),
                    route: text(l.get("route")),
                    model: spec.and_then(|s| s.model.clone()),
                    effort: spec.and_then(|s| s.effort.clone()),
                    departments: strings(l.get("departments")),
                    triggers: ["en", "ar"].iter().flat_map(|lang| strings(triggers.and_then(|t| t.get(lang)))).map(|t| words_of(&t)).filter(|w| !w.is_empty()).collect(),
                    flow: strings(l.get("flow")),
                    id,
                })
            })
            .collect();
        let clear = raw.get("clear");
        Self { clear_score: number(clear.and_then(|c| c.get("score")), 2), clear_margin: number(clear.and_then(|c| c.get("margin")), 1), lanes }
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.lanes.is_empty()
    }

    /// The lane of this id: what a reader named, when the words alone did not.
    #[must_use]
    pub fn by_id(&self, id: &str) -> Option<&Lane> {
        self.lanes.iter().find(|l| l.id == id)
    }

    /// What the words give each lane, in the table's order: the numbers [`Self::classify`] decides by.
    #[must_use]
    pub fn scores(&self, words: &str, dept: &str) -> Vec<LaneScore> {
        let (found, opens) = opening(words);
        let raw: Vec<usize> = self.lanes.iter().map(|l| l.score(&found, opens)).collect();
        self.lanes
            .iter()
            .enumerate()
            .map(|(n, lane)| {
                let score = raw[n];
                // The department only strengthens a lane the words already put ahead: it never decides between equals.
                let ahead = score > 0 && raw.iter().enumerate().all(|(m, &other)| m == n || other < score);
                let ours = lane.departments.iter().any(|d| d == dept);
                LaneScore { id: lane.id.clone(), score: score + usize::from(ahead && ours) }
            })
            .collect()
    }

    /// The lane the words name clearly, else none (unsure).
    #[must_use]
    pub fn classify(&self, words: &str, dept: &str) -> Option<&Lane> {
        let scores = self.scores(words, dept);
        // A tie has no margin, so which of the equals stands first does not matter.
        let (best, top) = scores.iter().enumerate().map(|(n, s)| (n, s.score)).max_by_key(|&(_, score)| score)?;
        let second = scores.iter().enumerate().filter(|&(n, _)| n != best).map(|(_, s)| s.score).max().unwrap_or(0);
        self.lanes.get(best).filter(|_| top > 0 && top >= self.clear_score && top - second >= self.clear_margin)
    }

    /// Every lane as this department would run it; what the person chose for a lane (`own`) stands over kun's model and effort.
    #[must_use]
    /// `plain`: the work is Claude Code's own, not a department lead's, so only a model the person set for the lane counts.
    pub fn choices(&self, pack: Option<&GatePack>, own: &LaneModels, plain: bool) -> Vec<LaneChoice> {
        self.lanes
            .iter()
            .map(|l| {
                let route = l.route_in(pack);
                let mine = own.get(&l.id).copied().unwrap_or_default();
                LaneChoice {
                    id: l.id.clone(),
                    en: l.en.clone(),
                    ar: l.ar.clone(),
                    route: route.map(|r| r.id.clone()),
                    mode: route.map(|r| r.mode.clone()),
                    model: mine.model.map(|m| m.alias().to_owned()).or_else(|| l.model.clone().filter(|_| !plain)),
                    effort: mine.effort.map(|e| e.alias().to_owned()).or_else(|| l.effort.clone().filter(|_| !plain)),
                }
            })
            .collect()
    }
}

impl Lane {
    /// The words of the trigger phrases found. A longer phrase weighs more, and no word of the text counts twice: "ship it"
    /// is 2, not the 3 that "ship" and "ship it" would add up to. The words that open the request (`opens`) weigh one more: "explain
    /// how the table is built" asks for an explanation.
    fn score(&self, found: &Folded, opens: usize) -> usize {
        let mut hits: Vec<(usize, Vec<usize>)> = self.triggers.iter().map(|w| (w.len(), found.find(w))).filter(|(_, at)| !at.is_empty()).collect();
        hits.sort_by_key(|(len, _)| std::cmp::Reverse(*len));
        let mut taken = vec![false; found.toks.len()];
        let mut score = 0;
        for (len, at) in hits {
            if let Some(&start) = at.iter().find(|&&s| taken[s..s + len].iter().all(|t| !t)) {
                taken[start..start + len].fill(true);
                score += len + usize::from(start == opens);
            }
        }
        score
    }

    fn route_in<'a>(&self, pack: Option<&'a GatePack>) -> Option<&'a Route> {
        let id = self.route.as_deref()?;
        pack?.info.routes.iter().find(|r| r.id == id)
    }
}

/// Whether a first message is the person's own words: not a filled formula or a /command.
#[must_use]
pub fn nameable(raw: &str, gate: &Gate) -> bool {
    !already_formula(raw) && !already_formula(&gate.corrected) && !raw.trim_start().starts_with('/')
}

/// Whether the lane may also arrange it, and the reader be asked: a matched formula already has its route and steps.
#[must_use]
pub fn eligible(raw: &str, gate: &Gate) -> bool {
    gate.formula.is_none() && nameable(raw, gate)
}

/// Moves the gate onto the lane's route, unless the person picked a route or asked to act now, the pack lacks it, or it
/// would let a plan-mode run change things.
pub fn apply_route(gate: &mut Gate, lane: &Lane, pack: Option<&GatePack>, route_picked: bool) {
    let Some(route) = lane.route_in(pack) else { return };
    let widens = gate.mode.as_deref() == Some("plan") && route.mode != "plan";
    if route_picked || gate.act || widens {
        return;
    }
    gate.route = Some(route.id.clone());
    gate.mode = Some(route.mode.clone());
    gate.agent = route.agent.clone().or_else(|| pack.and_then(|p| p.info.lead.clone()));
    gate.lane.clone_from(&route.lane);
}

/// Takes a run out of plan mode unless somebody asked for it: the person picked the route or asked for a plan in words, or the
/// matched formula names the plan route. Every pack's default route is `plan`, and a plan changes nothing until it is accepted,
/// so a plain request used to end with no work done.
pub fn plan_only_if_asked(gate: &mut Gate, pack: Option<&GatePack>, route_picked: bool) {
    if gate.mode.as_deref() != Some("plan") || route_picked || asks_to_plan(&gate.corrected) {
        return;
    }
    let Some(info) = pack.map(|p| &p.info) else { return };
    let named = gate.formula.as_deref().and_then(|id| pack?.formulas.iter().find(|f| f.id == id)).and_then(|f| f.route.as_deref());
    if named.is_some_and(|r| gate.route.as_deref() == Some(r)) {
        return;
    }
    let Some(work) = info.routes.iter().find(|r| r.id == "do" && r.mode != "plan").or_else(|| info.routes.iter().find(|r| r.mode != "plan")) else { return };
    gate.route = Some(work.id.clone());
    gate.mode = Some(work.mode.clone());
    gate.agent = work.agent.clone().or_else(|| info.lead.clone());
    gate.lane.clone_from(&work.lane);
}

#[cfg(test)]
#[path = "lanes_test.rs"]
mod tests;
