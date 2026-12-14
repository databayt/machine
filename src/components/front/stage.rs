//! front — what a first message does with the front layer's answers: an answer, the split card, or "run on" with the gate's
//! result and maybe a brief. The page's `frontStage` (front/flow.ts), equal to it case by case in `stage.fixture.json`.
//!
//! The asking stays on the page (the sources, their hedge and their breaker are timers and state of the page): [`plan`] says
//! whether anybody is asked and what, the page asks, and [`apply`] turns the replies into the outcome. It never widens what
//! the gate decided: the gate's department and formula stand; the model may fill what the gate left open.

use serde::{Deserialize, Serialize};

use super::{SPLIT_TEXT_MAX, TEXT_MAX};
use crate::{
    gate::{
        facts::{PackFacts, RouteFacts, pack_for},
        formula::is_loose,
        refs::already_formula,
    },
    intent::{
        fold::{js_trim, utf16_len},
        read::{Gate, Scores},
    },
};

/// The reader the page chose for this send: who it is, and how it must be asked.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct SourceInfo {
    pub name: String,
    /// A slow reader with one slot: the brief is asked after the decision, never beside it.
    pub serial: bool,
    /// A reader that writes no brief.
    pub no_brief: bool,
    /// A reader that names no intent lane: this computer's, when Haiku may not be asked.
    pub no_intent: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct DecisionIn {
    pub kind: String,
    pub dept: Option<String>,
    pub route: Option<String>,
    pub reply: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct BriefIn {
    pub task: String,
    pub details: Vec<String>,
    pub missing: Vec<String>,
}

/// One reader's answer to one job, as the page checked it (`sane`).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct ReplyIn {
    pub ok: bool,
    pub reason: String,
    pub ms: u64,
    pub op: String,
    pub decision: Option<DecisionIn>,
    pub brief: Option<BriefIn>,
    /// The intent lane the reader named, or `unsure`.
    pub intent: Option<String>,
    /// Who answered, when a reader that combines others names the one that did.
    pub source: Option<String>,
}

/// The answers of the readers: the decision, and the brief and the intent lane when they were asked for.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Replies {
    pub decide: ReplyIn,
    pub brief: Option<ReplyIn>,
    pub intent: Option<ReplyIn>,
}

/// What the front layer did, kept on the run's trace (this computer only, never uploaded).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub source: Option<String>,
    pub kind: Option<String>,
    pub applied: Option<String>,
    pub reason: Option<String>,
    pub ms: Option<u64>,
    pub brief_ms: Option<u64>,
}

#[derive(Debug, Clone)]
pub enum Outcome {
    Run { gate: Box<Gate>, brief: Option<String>, note: Option<Note> },
    Answer { gate: Box<Gate>, reply: String, note: Note },
    Split { gate: Box<Gate>, note: Note },
}

/// What the page asks the reader: the text, the department the gate placed (the reader is told, never asked to change it),
/// the scores (for the several-jobs test) and whether a brief is wanted too.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AskSpec {
    pub text: String,
    pub dept: Option<String>,
    pub scores: Scores,
    pub want_brief: bool,
    /// Ask for the intent lane too. The caller's to set: the lane table is the gate's, not the front layer's.
    pub want_intent: bool,
}

pub enum Plan {
    /// Nobody is asked: this is the outcome.
    Done(Outcome),
    Ask(AskSpec),
}

/// What the gate placed clearly (a department, a formula, and not loose) pays no wait.
#[must_use]
pub fn gate_left_open(g: &Gate) -> bool {
    !(g.dept.as_deref().is_some_and(|d| !d.is_empty()) && g.formula.as_deref().is_some_and(|f| !f.is_empty()) && !g.loose)
}

/// The route of `pack` that means `meaning`: `plan` is the one that runs read-only, `quick` and `do` are the working routes of
/// those names. A pack without one answers None, and the gate's own route stands.
#[must_use]
pub fn route_for<'a>(pack: Option<&'a PackFacts>, meaning: &str) -> Option<&'a RouteFacts> {
    let routes = pack.map_or(&[][..], |p| &p.routes[..]);
    if meaning == "plan" {
        return routes.iter().find(|r| r.id == "plan" && r.mode == "plan").or_else(|| routes.iter().find(|r| r.mode == "plan"));
    }
    routes.iter().find(|r| r.id == meaning && r.mode != "plan")
}

/// The text the worker is asked: the brief's task and details, what is still missing as open questions, and the person's own
/// words, always, so a rewrite never costs them anything.
#[must_use]
pub fn brief_text(b: &BriefIn, original: &str, ar: bool) -> String {
    let (open, words) = if ar { ("أسئلة مفتوحة (اسأل إن غيّر الجواب النتيجة، ولا تخمّن)", "كلام الشخص بنصه") } else { ("Open questions (ask if the answer changes the result, never guess)", "The person's own words") };
    let bullets = |l: &[String]| l.iter().map(|d| format!("- {d}")).collect::<Vec<_>>().join("\n");
    let mut parts = vec![js_trim(&b.task).to_owned()];
    if !b.details.is_empty() {
        parts.push(bullets(&b.details));
    }
    if !b.missing.is_empty() {
        parts.push(format!("{open}:\n{}", bullets(&b.missing)));
    }
    parts.push(format!("{words}:\n{}", js_trim(original)));
    parts.join("\n\n")
}

fn blank(source: Option<&str>) -> Note {
    Note { source: source.map(str::to_owned), ..Note::default() }
}

/// Whether anybody is asked. `want_brief` says the gate found the text loose and a refine is available.
#[must_use]
pub fn plan(g: &Gate, source: Option<&SourceInfo>, want_brief: bool) -> Plan {
    let Some(source) = source else { return Plan::Done(Outcome::Run { gate: Box::new(g.clone()), brief: None, note: None }) };
    let skip = |reason: &str| Plan::Done(Outcome::Run { gate: Box::new(g.clone()), brief: None, note: Some(Note { reason: Some(reason.to_owned()), ..blank(Some(&source.name)) }) });
    let text = js_trim(&g.corrected);
    if text.is_empty() {
        return skip("empty");
    }
    if already_formula(text) {
        return skip("formula");
    }
    if !gate_left_open(g) {
        return skip("placed");
    }
    if utf16_len(text) > TEXT_MAX {
        return skip("too_long");
    }
    Plan::Ask(AskSpec { text: text.to_owned(), dept: g.dept.clone(), scores: g.scores.clone(), want_brief: want_brief && !source.no_brief, want_intent: false })
}

/// What `apply` needs besides the replies.
pub struct Applying<'a> {
    pub gate: &'a Gate,
    pub packs: &'a [PackFacts],
    /// The person's words (without any references block): the brief keeps them as they were typed.
    pub original: &'a str,
    /// References are attached: nothing is answered over them.
    pub has_refs: bool,
    pub ar: bool,
    pub source: &'a SourceInfo,
    pub replies: &'a Replies,
}

fn used(parts: &[Option<String>]) -> Option<String> {
    Some(parts.iter().flatten().cloned().collect::<Vec<_>>().join(" · ")).filter(|s| !s.is_empty())
}

/// The outcome once the readers have answered. `rerun` reads the message as it would be had that department been chosen by
/// hand (None: the reader refused, and the gate stands); `split_allowed` says whether a chat in a department may be split.
#[allow(clippy::many_single_char_names)] // the page's own short names (gate, decision, brief), kept so the port reads line for line
pub fn apply(i: &Applying<'_>, rerun: &mut dyn FnMut(&str) -> Option<Gate>, split_allowed: &mut dyn FnMut(&str) -> bool) -> Outcome {
    let g = i.gate;
    let (d, b) = (&i.replies.decide, i.replies.brief.as_ref());
    let source = d.source.clone().unwrap_or_else(|| i.source.name.clone());
    let text = js_trim(&g.corrected);
    // A usable brief replaces the refine, whatever the decision turns out to be.
    let brief = b.filter(|b| b.ok && b.op == "brief").and_then(|b| b.brief.as_ref()).filter(|b| !js_trim(&b.task).is_empty()).map(|b| brief_text(b, i.original, i.ar));
    let mut note = Note { brief_ms: b.map(|b| b.ms), ..blank(Some(&source)) };
    if let Some(b) = b.filter(|_| brief.is_none()) {
        note.reason = Some(if b.ok { "bad_reply".to_owned() } else { b.reason.clone() });
    }
    let run = |gate: Gate, note: Note| Outcome::Run { gate: Box::new(gate), brief: brief.clone(), note: Some(note) };
    let Some(dec) = d.decision.as_ref().filter(|_| d.ok && d.op == "decide") else {
        let reason = if d.ok { "bad_reply".to_owned() } else { d.reason.clone() };
        let reason = match &note.reason {
            Some(r) => format!("{reason}, brief: {r}"),
            None => reason,
        };
        return run(g.clone(), Note { reason: Some(reason), ms: Some(d.ms), applied: brief.as_ref().map(|_| "brief".to_owned()), ..note });
    };
    let noted = Note { kind: Some(dec.kind.clone()), ms: Some(d.ms), ..note };
    let run_on = |gate: Gate, applied: &[Option<String>], reason: Option<String>| {
        let mut parts = applied.to_vec();
        parts.push(brief.as_ref().map(|_| "brief".to_owned()));
        let note = Note { applied: used(&parts), reason: reason.or_else(|| noted.reason.clone()), ..noted.clone() };
        run(gate, note)
    };
    match dec.kind.as_str() {
        "answer" => {
            // Small talk only: real work is never answered with a reply. The gate placing anything, or references attached, means work.
            if g.dept.is_some() || g.formula.is_some() || i.has_refs || js_trim(&dec.reply).is_empty() {
                return run_on(g.clone(), &[], Some("gate_placed".to_owned()));
            }
            Outcome::Answer { gate: Box::new(g.clone()), reply: js_trim(&dec.reply).to_owned(), note: Note { applied: Some("answer".to_owned()), ..noted } }
        }
        "split" => {
            if utf16_len(text) > SPLIT_TEXT_MAX {
                return run_on(g.clone(), &[], Some("too_long".to_owned()));
            }
            // A private department's chat is never offered a split: its steps would be public issues.
            if !split_allowed(&g.used_dept) {
                return run_on(g.clone(), &[], Some("private".to_owned()));
            }
            Outcome::Split { gate: Box::new(g.clone()), note: Note { applied: Some("split".to_owned()), ..noted } }
        }
        "delegate" => delegate(i, dec, &source, rerun, &run_on),
        _ => run_on(g.clone(), &[], None),
    }
}

/// Runs on with this gate, what was applied and why not the rest.
type RunOn<'a> = dyn Fn(Gate, &[Option<String>], Option<String>) -> Outcome + 'a;

fn delegate(i: &Applying<'_>, dec: &DecisionIn, source: &str, rerun: &mut dyn FnMut(&str) -> Option<Gate>, run_on: &RunOn<'_>) -> Outcome {
    let g = i.gate;
    let mut next = g.clone();
    let mut applied: Vec<Option<String>> = Vec::new();
    let mut reason: Option<String> = None;
    // The gate's own department stands. The model fills a missing one, and only with a department this person may use.
    if g.dept.is_none()
        && let Some(dept) = dec.dept.as_deref().filter(|d| !d.is_empty())
    {
        if pack_for(i.packs, dept).is_none() {
            reason = Some("unauthorised".to_owned());
        } else if let Some(placed) = rerun(dept) {
            let loose = is_loose(&placed.corrected, Some(dept));
            let mut why = placed.why.clone();
            why.push(format!("front:{source}"));
            next = Gate { dept: Some(dept.to_owned()), loose, why, ..placed };
            applied.push(Some(format!("dept {dept}")));
        } else {
            // the reader refused: the gate's own placement stands
            reason = Some("unreadable".to_owned());
        }
    }
    // The route: the department's own route with that meaning; a formula that names its route keeps it.
    let pack = pack_for(i.packs, &next.used_dept);
    let formula_route = next.formula.as_deref().and_then(|id| pack?.formulas.iter().find(|f| f.id == id)).and_then(|f| f.route.as_deref()).filter(|r| !r.is_empty());
    let named = formula_route.is_some_and(|fr| pack.is_some_and(|p| p.routes.iter().any(|r| r.id == fr)));
    let want = dec.route.as_deref().filter(|r| !r.is_empty());
    let meant = want.filter(|_| !named).and_then(|r| route_for(pack, r));
    if let Some(m) = meant.filter(|m| next.route.as_deref() != Some(m.id.as_str())) {
        next.route = Some(m.id.clone());
        next.mode = Some(m.mode.clone());
        next.agent = m.agent.clone().or_else(|| pack.and_then(|p| p.lead.clone()));
        next.lane.clone_from(&m.lane);
        applied.push(Some(format!("route {}", m.id)));
    }
    let no_route = want.is_some() && meant.is_none() && formula_route.is_none();
    run_on(next, &applied, reason.or_else(|| no_route.then(|| "no_route".to_owned())))
}
