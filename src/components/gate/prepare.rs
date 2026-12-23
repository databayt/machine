//! The silent pipeline of one send: read the text, let the front layer and the refine have their say, build the prompt,
//! write the ledger line. The page's `runPrepare` (gate/prepare.ts), in Rust, so one send is one call instead of a round trip
//! per step. Every failure along the way falls back to the plain text: a send is never lost to the gate.
//!
//! The intent lane is read from the words first (`lanes.rs`). When they are unsure and the reader may use Haiku, it is asked
//! in the same step as the decision; what it names is applied as the words' own lane would be.
//!
//! What stays on the page is what holds a timer, a state of its own or a model: the front layer's readers (their hedge and
//! breaker) and the refine. `run` answers with what must be asked ([`Step::Front`], [`Step::Refine`]); the page asks and calls
//! again with the same input and the answers so far. Each call reads the text again, which costs nothing, so no state is kept.

use std::time::Instant;

use super::{
    enhance::{Extras, enhance, flow_lines},
    facts::{GateFacts, PackFacts, TaskFacts, pack_for},
    lanes::{IntentLane, Lane, LaneTable, apply_route, eligible, nameable, plan_only_if_asked},
    ledger::{Line, Stages},
    line::{LineExtras, new_line},
    notes::{with_notes, with_typed},
    prepare_types::{FrontOut, PrepareInput, Prepared, StagesOut, Step},
    formula::is_short,
    refs::{already_formula, parse_refined, row_title, split_references},
    settle::{category_of, plain_gate, plain_task, settle_task},
    signals::Signals,
    standard::{CHANGES, Parts, standard},
    types::GatePack,
};
use crate::{
    front::stage::{Applying, Outcome, Plan, Replies, apply, plan},
    intent::{
        fold::{Folded, js_round, words_of},
        read::{Gate, TaskSpec},
        question::is_question,
        slots::Seen,
        Reading, Request,
    },
    settings::LaneModels,
};

/// What a send reads and writes: the packs and categories, Rust's reader, the departments' data class and the ledger.
pub trait Deps {
    /// The packs of the departments this machine may use (empty when they cannot be read).
    fn packs(&self) -> Vec<GatePack>;
    /// The category file (an empty list when it cannot be read).
    fn categories(&self) -> serde_json::Value;
    /// Kun's intent lanes (empty when the table cannot be read).
    fn lanes(&self) -> LaneTable;
    /// The model and effort the person chose per lane (empty when the settings cannot be read).
    fn lane_models(&self) -> LaneModels;
    /// None when Rust refuses the text.
    fn read(&self, request: &Request) -> Option<Reading>;
    /// Whether a chat in this department may be offered the split card (its data is `own`).
    fn owns_data(&self, dept: &str) -> bool;
    /// None when the ledger could not be written (the send goes on).
    fn record(&self, line: Line) -> Option<Line>;
}

fn ms(from: Instant, to: Instant) -> u64 {
    // Whole milliseconds, as the page rounded them.
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    let n = js_round(to.duration_since(from).as_secs_f64() * 1000.0) as u64;
    n
}

/// The slots the person picked from the options whose words are still in the text (as typed or as corrected).
fn live_slots(i: &PrepareInput, texts: [&str; 2]) -> Vec<String> {
    let (a, b) = (Folded::new(texts[0]), Folded::new(texts[1]));
    let seen = Seen { text: texts[0], raw: &a, corrected: &b };
    i.picks.iter().filter(|p| seen.has(&words_of(&p.value))).map(|p| p.slot.clone()).collect()
}

/// The lane the reader named, when it answered with one the table has.
fn named_lane<'a>(table: &'a LaneTable, replies: Option<&Replies>) -> Option<&'a Lane> {
    let reply = replies?.intent.as_ref().filter(|r| r.ok && r.op == "intent")?;
    table.by_id(reply.intent.as_deref()?)
}

/// The person writes Arabic: the app is in Arabic, or the words are.
fn arabic(i: &PrepareInput, body: &str) -> bool {
    i.lang == "ar" || body.chars().any(|c| ('\u{600}'..='\u{6ff}').contains(&c))
}

/// A department only the learned reader named, with no formula to run there, moves nobody: the request stays where the person is.
/// It still moves from a department whose data is its own to a private one, since that only makes the run safer.
fn stay_when_unsure(gate: &mut Gate, selected: &str, route: Option<&String>, deps: &impl Deps) {
    let unsure = gate.formula.is_none() && gate.used_dept != selected && gate.why.iter().map(String::as_str).eq(["learned"]);
    if unsure && (deps.owns_data(&gate.used_dept) || !deps.owns_data(selected)) {
        *gate = Gate { dept: None, used_dept: selected.to_owned(), route: route.cloned(), mode: None, agent: None, lane: None, sub: None, ..gate.clone() };
    }
}

/// The send, as far as it can go without the page: done, or what to ask first.
#[allow(clippy::too_many_lines)]
pub fn run(i: &PrepareInput, deps: &impl Deps) -> Step {
    let t0 = Instant::now();
    let (packs, cats) = (deps.packs(), deps.categories());
    let facts: Vec<PackFacts> = packs.iter().map(PackFacts::from).collect();
    let t1 = Instant::now();
    // The references block is material, not the person's words: the gate scores and classifies the body only. The ledger keeps
    // the whole original as `raw` and the block goes back on the prompt as it was written.
    let split = split_references(&i.raw);
    let block = split.as_ref().map_or("", |s| s.block.as_str());
    let body = split.as_ref().map_or(i.raw.as_str(), |s| s.body.as_str());
    let attachments: Vec<String> = split.as_ref().map(|s| s.rows.iter().map(|r| row_title(r)).collect()).unwrap_or_default();
    let full = i.mode == "full";
    // One reader, Rust's, for the gate, the task and the front layer's rerun. A refusal is None, never an error.
    let read = |dept: &str, rewrite: Option<(&str, &str)>| -> Option<Reading> {
        deps.read(&Request {
            text: body.to_owned(),
            source: i.source.clone(),
            selected_dept: dept.to_owned(),
            repo: i.repo.clone(),
            hidden: i.hidden.clone(),
            rejected: i.rejected.clone(),
            attachments: attachments.clone(),
            picks: i.picks.clone(),
            id: i.id.clone(),
            refined: rewrite.map(|r| r.0.to_owned()),
            rewritten_by: rewrite.map(|r| r.1.to_owned()),
            ..Request::default()
        })
    };
    let whole = |g: Gate| if split.is_some() { Gate { raw: i.raw.clone(), ..g } } else { g };
    let first = read(&i.selected_dept, None);
    let filled = first.as_ref().map(|r| r.outcome.filled.clone());
    let had_reading = first.is_some();
    let (mut gate, mut task0): (Gate, TaskSpec) = if let Some(r) = first {
        (whole(r.gate), r.task)
    } else {
        let g = plain_gate(&i.raw, body, &i.source, &i.selected_dept, i.repo.as_deref());
        let t = plain_task(&g, &i.id, &attachments);
        (g, t)
    };
    let t2 = Instant::now();
    let settle = |t: TaskSpec, g: &Gate| settle_task(t, &g.raw, &g.corrected, g.dept.as_deref(), &g.used_dept);
    let mut prompt = format!("{}{block}", gate.corrected);
    let (mut refined, mut rewritten_by) = (false, "refine");
    let (mut route, mut is_plan, mut department) = (None, false, None);
    let mut refine_ms = None;
    let mut front = FrontOut::Run { note: None };
    let mut intent_lane: Option<IntentLane> = None;
    let mut lane_scores = Vec::new();
    let mut t3 = Instant::now();
    let task: TaskSpec = if full {
        // Decided before the front layer may place a department: a loose text still gets its refine when no brief came back.
        let loose_refine = gate.loose && i.refine && !i.preview && !already_formula(&gate.corrected);
        // The front layer reads what the gate left open, once, and a loose text's brief is asked for in the same wait. The
        // gate's own department and formula stand; anything it cannot use leaves `front` as "run on".
        // A department a repo brings is not one of the eight the front layer knows: nobody is asked.
        let source = i.front.as_ref().filter(|_| had_reading && !i.preview && crate::pack::guest::repo_of_department(&i.selected_dept).is_none());
        let table = deps.lanes();
        let outcome = match plan(&gate, source, loose_refine) {
            Plan::Done(o) => o,
            Plan::Ask(mut ask) => {
                if let (Some(replies), Some(source)) = (&i.replies.front, source) {
                    let ar = arabic(i, body);
                    let ctx = Applying { gate: &gate, packs: &facts, original: body, has_refs: split.is_some(), ar, source, replies };
                    apply(&ctx, &mut |dept| read(dept, None).map(|r| whole(r.gate)), &mut |dept| !i.private && deps.owns_data(dept))
                } else {
                    // Asked beside the decision, so it costs no second wait: only a lane-eligible message the words leave unsure.
                    ask.want_intent = source.is_some_and(|s| !s.no_intent) && !table.is_empty() && eligible(body, &gate) && table.classify(&gate.corrected, &gate.used_dept).is_none();
                    return Step::Front { ask };
                }
            }
        };
        let (placed, mut brief);
        match outcome {
            Outcome::Run { gate: g, brief: b, note } => {
                placed = g.used_dept != gate.used_dept;
                (gate, brief, front) = (*g, b, FrontOut::Run { note });
            }
            Outcome::Answer { gate: g, reply, note } => {
                placed = g.used_dept != gate.used_dept;
                (gate, brief, front) = (*g, None, FrontOut::Answer { reply, note });
            }
            Outcome::Split { gate: g, note } => {
                placed = g.used_dept != gate.used_dept;
                (gate, brief, front) = (*g, None, FrontOut::Split { note });
            }
        }
        // A question is answered: it never starts a formula that does something.
        if is_question(body) && packs.iter().flat_map(|p| &p.formulas).any(|f| gate.formula.as_deref() == Some(&f.id) && f.acts()) {
            gate.formula = None;
        }
        stay_when_unsure(&mut gate, &i.selected_dept, i.route.as_ref(), deps);
        if nameable(body, &gate) {
            lane_scores = table.scores(&gate.corrected, &gate.used_dept);
        }
        // A department the front layer placed has its own formula and sub: the task is read again with it.
        if placed && let Some(again) = read(&gate.used_dept, None) {
            task0 = again.task;
        }
        let mut settled = settle(task0, &gate);
        t3 = Instant::now();
        if matches!(front, FrontOut::Run { .. }) {
            // (A short message has nothing to rewrite: with no brief from the front layer it goes as typed, at once.)
            let pack = pack_for(&facts, &gate.used_dept);
            let mut text = gate.corrected.clone();
            let mut refined_text = None;
            if let Some(b) = brief.take() {
                // The front layer's brief replaces the Sonnet refine: the person's own words are inside it.
                refined_text = Some(b.clone());
                text = b;
                refined = true;
                rewritten_by = "front";
            } else if loose_refine && !is_short(&gate.corrected) {
                let Some(answer) = &i.replies.refine else { return Step::Refine { text, dept: gate.used_dept } };
                let ids: Vec<String> = pack.map(|p| p.routes.iter().map(|r| r.id.clone()).collect()).unwrap_or_default();
                if let Some(out) = answer.text.as_deref().map(|t| parse_refined(t, &ids).0).filter(|o| !o.is_empty()) {
                    // The person's own words stay under it, as in the front layer's brief: their language and what the rewrite missed.
                    let out = format!("{out}\n\nThe person's own words:\n{}", gate.corrected);
                    refined_text = Some(out.clone());
                    text = out;
                    refined = true;
                }
                t3 = Instant::now();
                refine_ms = Some(answer.ms);
            }
            // The intent lane is read from the person's own words, once the department is settled; else what the reader named.
            let own_pack = packs.iter().find(|p| p.info.department == gate.used_dept);
            let lane = nameable(body, &gate).then(|| table.classify(&gate.corrected, &gate.used_dept).or_else(|| named_lane(&table, i.replies.front.as_ref()))).flatten();
            // A matched formula keeps its own route and steps: its lane is only named (the chip, and the model it leaves open).
            let arranges = gate.formula.is_none();
            plan_only_if_asked(&mut gate, own_pack, i.route_picked);
            if let Some(lane) = lane {
                if arranges {
                    apply_route(&mut gate, lane, own_pack, i.route_picked);
                    plan_only_if_asked(&mut gate, own_pack, i.route_picked);
                }
                intent_lane = Some(IntentLane { id: lane.id.clone(), choices: table.choices(own_pack, &deps.lane_models(), arranges) });
            }
            let flow = lane.filter(|_| arranges).map(|l| l.flow.as_slice()).unwrap_or_default();
            // The line keeps the dictionary-corrected text; the refined brief only shapes what the agent is asked. Refine answers in
            // the pack's own five headings, so a refined brief is already a formula: it goes as it is, the references block after it.
            if let Some(rt) = &refined_text {
                // The task is read again from the gate as it stands now, with the rewrite on it (the department the front layer placed stays).
                let again = read(&gate.used_dept, Some((rt, rewritten_by)));
                settled = settle(again.map_or_else(|| TaskSpec { refined: Some(rt.clone()), ..settled.clone() }, |a| a.task), &gate);
            }
            let (stays, ar) = (gate.used_dept == i.selected_dept, arabic(i, body));
            let chosen = i.signals.lines(stays, ar);
            let rows: Vec<String> = split.as_ref().map(|s| s.rows.clone()).unwrap_or_default();
            prompt = if already_formula(&text) {
                // A brief that is already a formula goes as it is; the lane's lines follow it.
                let lines = flow_lines(flow);
                format!("{text}{block}{}{lines}{}", if lines.is_empty() { "" } else { "\n\n" }, i.signals.block(stays, ar))
            } else if arranges && i.standard && !is_short(&text) {
                // One request: no formula matched, and the words still go in the standard form, filled with what is known.
                let (g, tf) = (GateFacts::from(&gate), TaskFacts::from(&settled));
                standard(&text, &g, pack, &Parts { task: Some(&tf), refs: &rows, chosen: &chosen, flow, changes: gate.act || lane.is_some_and(|l| CHANGES.contains(&l.id.as_str())) }, ar)
            } else if arranges {
                // No formula matched: the words and a few notes, never a form.
                let (g, tf) = (GateFacts::from(&gate), TaskFacts::from(&settled));
                format!("{}{block}{}", with_notes(&text, &g, Some(&tf), flow, ar), i.signals.block(stays, ar))
            } else {
                let (g, tf) = (GateFacts { corrected: text, ..GateFacts::from(&gate) }, TaskFacts::from(&settled));
                let picked = live_slots(i, [body, &gate.corrected]);
                enhance(&g, pack, i.lang == "ar", Extras { task: Some(&tf), category: category_of(&settled, &cats).as_ref(), refs: &rows, picked: &picked, flow, chosen: &chosen })
            };
            route.clone_from(&gate.route);
            is_plan = gate.mode.as_deref() == Some("plan");
            department = gate.dept.clone().filter(|d| *d != i.selected_dept);
        } else {
            // An answer or the split card: no agent runs, so nothing is refined or enhanced. The ledger still keeps the words.
            prompt = format!("{}{block}", gate.corrected);
        }
        prompt = with_typed(prompt, body, &gate.corrected, arabic(i, body));
        settled
    } else {
        // A filled formula keeps its own words (the block is already in it); a reply is corrected.
        if already_formula(&i.raw) {
            prompt.clone_from(&i.raw);
        } else {
            prompt = with_typed(prompt, body, &gate.corrected, arabic(i, body));
        }
        // Only the panel's choices go with a reply: the selects were said when the chat began.
        prompt.push_str(&Signals { panel: i.signals.panel.clone(), panel_line: i.signals.panel_line.clone(), ..Signals::default() }.block(true, arabic(i, body)));
        gate = Gate { dept: None, used_dept: i.selected_dept.clone(), route: i.route.clone(), mode: None, agent: None, lane: None, skills: Vec::new(), ..gate };
        // A reply or a filled formula is not a new task: no category, no assumptions (they would only be noise on the ledger).
        TaskSpec { category: None, assumptions: Vec::new(), missing: Vec::new(), ..settle(task0, &gate) }
    };
    let task = i.signals.on_task(task, gate.used_dept == i.selected_dept);
    let t4 = Instant::now();
    let stages = Stages { load: ms(t0, t1), gate: ms(t1, t2), refine: refine_ms, enhance: ms(t3, t4) };
    let line = new_line(&gate, &LineExtras { id: &i.id, enhanced: &prompt, category: task.category.as_ref().map(|c| c.id.as_str()), assumptions: &task.assumptions, refined, stages: Some(stages.clone()) });
    let line = Line { intent: intent_lane.as_ref().map(|l| l.id.clone()), ..line };
    // A preview writes nothing: no ledger line, so the id stays empty.
    let line = if i.preview { None } else { deps.record(line) };
    let out = StagesOut { load: stages.load, gate: stages.gate, refine: stages.refine, enhance: stages.enhance, record: ms(t4, Instant::now()) };
    let pack = packs.iter().find(|p| p.info.department == gate.used_dept).cloned();
    Step::Done {
        prepared: Box::new(Prepared { id: if line.is_some() { i.id.clone() } else { String::new() }, gate, prompt, department, route, plan: is_plan, pack, line, refined, task, front, stages: out, intent_lane, lane_scores, filled }),
    }
}
