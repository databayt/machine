use std::cell::RefCell;

use serde_json::{Value, json};

use super::{
    lanes::LaneTable,
    ledger::Line,
    prepare::{Deps, run},
    prepare_types::{PrepareInput, Prepared, Step},
    refs::REF_HEAD,
    testkit::{CATEGORIES, LANES, PACKS, gate_of, gate_pack, same},
    types::GatePack,
};
use crate::{
    intent::{
        Reading, Request,
        read::{Gate, Missing, TaskCategory, TaskDepartment, TaskFormula, TaskRepo, TaskSource, TaskSpec},
        slots::Outcome,
    },
    settings::{LaneEffort, LaneModel, LaneModelName, LaneModels},
};

/// What Rust would answer for a request: the text corrected, the department it was given standing unless the words decide.
fn answer(r: &Request) -> Reading {
    let words = r.text.split_whitespace().count();
    let gate = gate_of(&json!({
        "source": r.source, "raw": r.text, "corrected": r.text.replace("promt", "prompt"), "usedDept": r.selected_dept, "loose": words < 3,
        "workRepo": r.repo, "route": "plan", "mode": "plan", "agent": "tech", "lane": "judge",
    }));
    let by = if gate.dept.is_none() { "selected" } else { "words" };
    let mut assumptions = Vec::new();
    if gate.dept.is_none() {
        assumptions.push(format!("The department is {}, the one picked by hand, because the words did not decide", gate.used_dept));
    }
    if r.refined.is_some() {
        assumptions.push("The request was rewritten by refine before it was sent".to_owned());
    }
    let mut sources = vec![
        TaskSource { kind: gate.source.clone(), value: None, authority: "explicit" },
        TaskSource { kind: "department".to_owned(), value: Some(gate.used_dept.clone()), authority: if gate.dept.is_none() { "selected" } else { "inferred" } },
    ];
    sources.extend(r.attachments.iter().map(|a| TaskSource { kind: "attachment".to_owned(), value: Some(a.clone()), authority: "provided" }));
    let task = TaskSpec {
        version: 1,
        id: r.id.clone(),
        original: gate.raw.clone(),
        corrected: gate.corrected.clone(),
        refined: r.refined.clone(),
        sources,
        department: TaskDepartment { id: gate.used_dept.clone(), sub: None, by },
        repo: TaskRepo { working: gate.work_repo.clone(), named: None, mismatch: false },
        category: Some(TaskCategory { id: "debugging".to_owned(), version: 2.0 }),
        formula: TaskFormula { id: None, by: "pack" },
        assumptions,
        missing: vec![Missing { id: "symptom".to_owned(), label: "what fails and how it shows (error text, page, steps)".to_owned() }],
        act: false,
    };
    Reading { gate, task, outcome: Outcome { filled: vec!["where".to_owned()], ..Outcome::default() } }
}

pub(super) struct Fake {
    reads: RefCell<Vec<Request>>,
    records: RefCell<Vec<Line>>,
    /// Departments whose read is refused (`*`: every read).
    refuse: Vec<&'static str>,
    owns: bool,
    ledger_down: bool,
    /// No table unless a test brings one: every other expectation is the send as it is without lanes.
    lanes: LaneTable,
    lane_models: LaneModels,
    /// Changes what the gate made of the words.
    pub(super) tweak: Option<fn(&mut Gate)>,
}

impl Fake {
    pub(super) fn new() -> Self {
        Self { reads: RefCell::default(), records: RefCell::default(), refuse: Vec::new(), owns: true, ledger_down: false, lanes: LaneTable::default(), lane_models: LaneModels::new(), tweak: None }
    }
    fn refusing(dept: &'static str) -> Self {
        Self { refuse: vec![dept], ..Self::new() }
    }
    fn depts(&self) -> Vec<String> {
        self.reads.borrow().iter().map(|r| r.selected_dept.clone()).collect()
    }
}

impl Deps for Fake {
    fn packs(&self) -> Vec<GatePack> {
        PACKS.as_array().unwrap().iter().map(|p| gate_pack(p["department"].as_str().unwrap())).collect()
    }
    fn categories(&self) -> Value {
        CATEGORIES.clone()
    }
    fn lanes(&self) -> LaneTable {
        self.lanes.clone()
    }
    fn lane_models(&self) -> LaneModels {
        self.lane_models.clone()
    }
    fn read(&self, request: &Request) -> Option<Reading> {
        self.reads.borrow_mut().push(request.clone());
        (!self.refuse.iter().any(|d| *d == "*" || *d == request.selected_dept)).then(|| {
            let mut reading = answer(request);
            if let Some(tweak) = self.tweak {
                tweak(&mut reading.gate);
            }
            reading
        })
    }
    fn owns_data(&self, _: &str) -> bool {
        self.owns
    }
    fn record(&self, line: Line) -> Option<Line> {
        if self.ledger_down {
            return None;
        }
        self.records.borrow_mut().push(line.clone());
        Some(line)
    }
}

pub(super) fn input(over: &Value) -> PrepareInput {
    let mut base = json!({ "raw": "fix the promt page", "source": "typed", "selectedDept": "tech", "lang": "en", "mode": "full", "id": "send-1" });
    for (k, v) in over.as_object().unwrap() {
        base[k] = v.clone();
    }
    serde_json::from_value(base).unwrap()
}

pub(super) fn done(step: Step) -> Prepared {
    match step {
        Step::Done { prepared } => *prepared,
        other => panic!("expected the send to be done, got {other:?}"),
    }
}

fn decide(d: &Value) -> Value {
    let mut decision = json!({ "kind": "unsure", "dept": null, "route": null, "reply": "" });
    for (k, v) in d.as_object().unwrap() {
        decision[k] = v.clone();
    }
    json!({ "ok": true, "op": "decide", "decision": decision, "ms": 1 })
}

const TYPED: &str = "The person's own words, before Kun corrected them (they win where the two differ):";
const OPEN: &str = "can you help me with something about the quarter";
const HAND_PICKED: &str = "The department is tech, the one picked by hand, because the words did not decide";

#[test]
fn rust_refusing_the_text_is_the_plain_send_and_it_is_still_recorded() {
    let deps = Fake::refusing("*");
    let p = done(run(&input(&json!({})), &deps));
    assert_eq!(p.gate.corrected, "fix the promt page");
    assert!(p.task.category.is_none() && p.task.missing.is_empty());
    assert_eq!(p.task.assumptions, [HAND_PICKED]);
    assert_eq!(p.prompt, "fix the promt page");
    assert_eq!(deps.records.borrow().len(), 1);
    assert_eq!(deps.records.borrow()[0].raw, "fix the promt page");
    assert_eq!(p.id, "send-1");
    assert!(p.filled.is_none());
}

#[test]
fn a_ledger_that_cannot_be_written_costs_the_id_not_the_send() {
    let deps = Fake { ledger_down: true, ..Fake::new() };
    let p = done(run(&input(&json!({})), &deps));
    assert!(p.line.is_none() && p.id.is_empty());
    assert!(p.prompt.starts_with("fix the prompt page\n"), "{}", p.prompt);
}

#[test]
fn record_mode_with_no_reader_keeps_the_words_and_the_selected_department() {
    let p = done(run(&input(&json!({ "mode": "record", "route": "plan" })), &Fake::refusing("*")));
    assert_eq!(p.prompt, "fix the promt page");
    assert_eq!((p.gate.route.as_deref(), p.gate.used_dept.as_str()), (Some("plan"), "tech"));
    assert!(p.task.category.is_none() && p.task.assumptions.is_empty());
}

#[test]
fn full_mode_reads_the_body_once_with_the_references_split_off() {
    let deps = Fake::new();
    let raw = format!("fix the promt page\n\n{REF_HEAD}\n- shot.png — /tmp/shot.png");
    let p = done(run(&input(&json!({ "raw": raw, "rejected": ["a→b"], "hidden": ["build"], "repo": "machine", "picks": [{ "slot": "where", "value": "in machine" }], "source": "voice" })), &deps));
    let reads = deps.reads.borrow();
    assert_eq!(reads.len(), 1);
    let r = &reads[0];
    assert_eq!((r.text.as_str(), r.source.as_str(), r.selected_dept.as_str(), r.repo.as_deref()), ("fix the promt page", "voice", "tech", Some("machine")));
    assert_eq!((&r.hidden[..], &r.rejected[..], &r.attachments[..], r.refined.as_deref(), r.rewritten_by.as_deref()), (&["build".to_owned()][..], &["a→b".to_owned()][..], &["shot.png".to_owned()][..], None, None));
    assert_eq!((r.picks[0].slot.as_str(), r.picks[0].value.as_str(), r.skipped.len(), r.id.as_str()), ("where", "in machine", 0, "send-1"));
    // the person's whole words stay on the gate and the task; the corrected body leads the prompt
    assert_eq!((p.gate.raw.as_str(), p.task.original.as_str()), (raw.as_str(), raw.as_str()));
    assert!(p.prompt.starts_with("fix the prompt page\n") && p.prompt.contains("shot.png") && p.prompt.contains("- Not given: what fails and how it shows"));
    assert_eq!((p.route.as_deref(), p.plan, p.id.as_str()), (Some("do"), false, "send-1"));
    assert_eq!(p.line.as_ref().and_then(|l| l.category.as_deref()), Some("debugging"));
    assert_eq!(p.filled, Some(vec!["where".to_owned()]));
}

#[test]
fn a_department_the_front_layer_placed_is_read_again_and_its_task_says_the_words_placed_it() {
    let asking = Fake::new();
    let src = json!({ "front": { "name": "fake" }, "raw": OPEN });
    // the first call has nothing to go on: it says what to ask
    let Step::Front { ask } = run(&input(&src), &asking) else { panic!("the reader is asked first") };
    assert_eq!((ask.text.as_str(), ask.dept, ask.want_brief), (OPEN, None, false));
    let replies = json!({ "front": { "decide": decide(&json!({ "kind": "delegate", "dept": "sales" })), "brief": null } });
    let mut with = src;
    with["replies"] = replies;
    let deps = Fake::new();
    let p = done(run(&input(&with), &deps));
    // the first read, the front layer's rerun with the department it chose, and the task read once more with it
    assert_eq!(deps.depts(), ["tech", "sales", "sales"]);
    assert_eq!((p.gate.dept.as_deref(), p.gate.used_dept.as_str(), p.department.as_deref()), (Some("sales"), "sales", Some("sales")));
    assert_eq!((p.task.department.id.as_str(), p.task.department.by), ("sales", "words"));
    assert!(!p.task.assumptions.iter().any(|a| a.contains("picked by hand")));
    let placed = p.task.sources.iter().find(|s| s.kind == "department").unwrap();
    assert_eq!((placed.value.as_deref(), placed.authority), (Some("sales"), "inferred"));
    assert!(matches!(p.front, super::prepare_types::FrontOut::Run { .. }));
}

#[test]
fn a_front_layer_that_is_refused_its_rerun_leaves_the_gate_as_it_was() {
    let deps = Fake::refusing("sales");
    let i = input(&json!({ "front": { "name": "fake" }, "raw": OPEN, "replies": { "front": { "decide": decide(&json!({ "kind": "delegate", "dept": "sales" })) } } }));
    let p = done(run(&i, &deps));
    assert_eq!((p.gate.dept.as_deref(), p.gate.used_dept.as_str(), p.department), (None, "tech", None));
    let super::prepare_types::FrontOut::Run { note: Some(note) } = p.front else { panic!("run on") };
    assert_eq!(note.reason.as_deref(), Some("unreadable"));
}

/// Long enough to rewrite, and no department in the words: the only text a send still has rewritten.
const ROUGH: &str = "fix that thing from before";

fn rough() -> Fake {
    Fake { tweak: Some(|g| g.loose = true), ..Fake::new() }
}

#[test]
fn a_short_message_is_never_rewritten() {
    for raw in ["hey", "fix", "fix it"] {
        let p = done(run(&input(&json!({ "raw": raw, "refine": true })), &Fake::new()));
        assert!(!p.refined && p.stages.refine.is_none(), "{raw}");
    }
}

#[test]
fn a_loose_text_asks_for_the_refine_and_reads_its_task_again_with_the_rewrite_on_it() {
    let deps = rough();
    let ask = run(&input(&json!({ "raw": ROUGH, "refine": true })), &deps);
    let Step::Refine { text, dept } = ask else { panic!("the refine is asked") };
    assert_eq!((text.as_str(), dept.as_str()), (ROUGH, "tech"));
    let brief = "```\n## Task\nFix the login page\n\n## Context\nx\n\n## References\n\n## Constraints\n\n## Deliverable\n\nroute: plan\n```";
    let deps = rough();
    let p = done(run(&input(&json!({ "raw": ROUGH, "refine": true, "replies": { "refine": { "text": brief, "ms": 42 } } })), &deps));
    assert!(p.refined);
    let reads = deps.reads.borrow();
    let again = reads.last().unwrap();
    assert!(again.refined.as_deref().unwrap().starts_with("## Task"));
    assert_eq!((again.rewritten_by.as_deref(), again.selected_dept.as_str()), (Some("refine"), "tech"));
    assert_eq!(p.task.refined, again.refined);
    assert!(p.task.assumptions.iter().any(|a| a.contains("refine")));
    assert!(p.prompt.starts_with("## Task\nFix the login page"), "{}", p.prompt);
    assert!(p.prompt.contains(&format!("The person's own words:\n{ROUGH}")), "{}", p.prompt);
    assert_eq!(p.stages.refine, Some(42));
    assert_eq!(p.line.as_ref().and_then(|l| l.stages.as_ref()).and_then(|s| s.refine), Some(42));
}

#[test]
fn a_refine_that_failed_leaves_the_text_unrefined_and_still_times_it() {
    let deps = rough();
    let p = done(run(&input(&json!({ "raw": ROUGH, "refine": true, "replies": { "refine": { "text": null, "ms": 7 } } })), &deps));
    assert!(!p.refined && p.task.refined.is_none());
    assert_eq!(p.stages.refine, Some(7));
    assert!(p.prompt.starts_with(ROUGH), "{}", p.prompt);
}

#[test]
fn a_brief_from_the_front_layer_replaces_the_refine() {
    let brief = json!({ "ok": true, "op": "brief", "brief": { "task": "Fix the login", "details": ["on Safari"], "missing": [] }, "ms": 9 });
    let deps = Fake::new();
    let i = input(&json!({ "raw": "fix it", "front": { "name": "haiku" }, "refine": true, "replies": { "front": { "decide": decide(&json!({})), "brief": brief } } }));
    let p = done(run(&i, &deps));
    assert!(p.refined && p.stages.refine.is_none());
    assert!(p.prompt.contains("Fix the login\n\n- on Safari\n\nThe person's own words:\nfix it"), "{}", p.prompt);
    let reads = deps.reads.borrow();
    assert_eq!(reads.last().unwrap().rewritten_by.as_deref(), Some("front"));
}

#[test]
fn small_talk_answered_by_the_front_layer_runs_nothing_and_enhances_nothing() {
    let deps = Fake::new();
    let i = input(&json!({ "raw": "hi", "front": { "name": "haiku" }, "replies": { "front": { "decide": decide(&json!({ "kind": "answer", "reply": " Hello! " })) } } }));
    let p = done(run(&i, &deps));
    let super::prepare_types::FrontOut::Answer { reply, .. } = &p.front else { panic!("answered") };
    assert_eq!(reply, "Hello!");
    assert_eq!((p.prompt.as_str(), p.route, p.plan, p.department), ("hi", None, false, None));
    assert_eq!(deps.records.borrow().len(), 1, "the ledger still keeps the words");
}

#[test]
fn a_split_is_not_offered_to_a_private_chat() {
    let split = decide(&json!({ "kind": "split" }));
    let at = |private: bool, owns: bool| {
        let deps = Fake { owns, ..Fake::new() };
        done(run(&input(&json!({ "raw": OPEN, "front": { "name": "haiku" }, "private": private, "replies": { "front": { "decide": split.clone() } } })), &deps)).front
    };
    assert!(matches!(at(false, true), super::prepare_types::FrontOut::Split { .. }));
    for (private, owns) in [(true, true), (false, false)] {
        let super::prepare_types::FrontOut::Run { note: Some(n) } = at(private, owns) else { panic!("run on") };
        assert_eq!(n.reason.as_deref(), Some("private"));
    }
}

#[test]
fn a_reply_or_a_filled_formula_is_corrected_and_recorded_with_no_category_and_the_selected_department() {
    let deps = Fake::new();
    let p = done(run(&input(&json!({ "mode": "record", "route": "plan", "raw": "yes do the promt page" })), &deps));
    assert_eq!(deps.reads.borrow().len(), 1);
    assert_eq!(p.prompt, format!("yes do the prompt page\n\n{TYPED}\nyes do the promt page"));
    assert_eq!((p.gate.dept.as_deref(), p.gate.used_dept.as_str(), p.gate.route.as_deref(), p.gate.mode.as_deref(), p.gate.skills.len()), (None, "tech", Some("plan"), None, 0));
    assert!(p.task.category.is_none() && p.task.assumptions.is_empty() && p.task.missing.is_empty());
    assert_eq!((p.task.department.id.as_str(), p.task.department.by), ("tech", "selected"));
    let formula = "## Task\nDo x\n\n## Context\ny";
    assert_eq!(done(run(&input(&json!({ "mode": "record", "raw": formula })), &Fake::new())).prompt, formula);
}

#[test]
fn a_preview_writes_nothing_asks_nobody_and_runs_no_model() {
    let deps = Fake::new();
    let i = input(&json!({ "raw": OPEN, "preview": true, "front": { "name": "haiku" }, "refine": true }));
    let p = done(run(&i, &deps));
    assert!(deps.records.borrow().is_empty());
    assert!(p.line.is_none() && p.id.is_empty() && !p.refined);
    assert_eq!(p.filled, Some(vec!["where".to_owned()]));
    assert!(matches!(p.front, super::prepare_types::FrontOut::Run { note: None }));
}

#[test]
fn the_answer_has_the_shape_the_page_reads() {
    let p = done(run(&input(&json!({})), &Fake::new()));
    let v = serde_json::to_value(&p).unwrap();
    let mut keys: Vec<&str> = v.as_object().unwrap().keys().map(String::as_str).collect();
    keys.sort_unstable();
    assert_eq!(keys, ["department", "filled", "front", "gate", "id", "intentLane", "laneScores", "line", "pack", "plan", "prompt", "refined", "route", "stages", "task"]);
    assert!(same(&v["front"], &json!({ "kind": "run", "note": null })));
    let mut stage_keys: Vec<&str> = v["stages"].as_object().unwrap().keys().map(String::as_str).collect();
    stage_keys.sort_unstable();
    assert_eq!(stage_keys, ["enhance", "gate", "load", "record"]);
    // what use-chat-send reads
    assert!(v["pack"]["routes"].is_array() && v["pack"].get("default_route").is_some());
    assert!(v["gate"]["scores"].is_object() && v["task"]["category"]["id"] == "debugging");
    // and what the page asks the pipeline for between calls
    let ask = serde_json::to_value(run(&input(&json!({ "raw": OPEN, "front": { "name": "haiku" } })), &Fake::new())).unwrap();
    assert_eq!(ask["kind"], "front");
    let mut ask_keys: Vec<&str> = ask["ask"].as_object().unwrap().keys().map(String::as_str).collect();
    ask_keys.sort_unstable();
    assert_eq!(ask_keys, ["dept", "scores", "text", "wantBrief", "wantIntent"]);
    let refine = serde_json::to_value(run(&input(&json!({ "raw": ROUGH, "refine": true })), &rough())).unwrap();
    assert_eq!(refine, json!({ "kind": "refine", "text": ROUGH, "dept": "tech" }));
    assert_eq!(serde_json::to_value(run(&input(&json!({})), &Fake::new())).unwrap()["kind"], "done");
}

#[test]
fn the_wire_the_page_sends_is_read_whole() {
    // exactly what gate/actions.test.ts asserts the page hands over, with the answers it adds
    let wire = json!({
        "raw": "fix the promt page", "source": "typed", "selectedDept": "tech", "repo": null, "rejected": ["a→b"], "lang": "en", "hidden": ["build"],
        "picks": [{ "slot": "where", "value": "x" }], "mode": "full", "route": "plan", "id": "send-1",
        "front": { "name": "fake", "serial": true, "noBrief": false, "noIntent": true }, "private": true, "refine": true, "preview": false,
        "replies": {
            "front": {
                "decide": { "ok": true, "op": "decide", "decision": { "kind": "delegate", "dept": "sales", "route": null, "reply": "" }, "ms": 5, "source": "local" },
                "brief": { "ok": false, "reason": "off", "ms": 0 },
            },
            "refine": { "text": null, "ms": 42 },
        },
    });
    let i: PrepareInput = serde_json::from_value(wire).expect("the page's wire is read");
    assert_eq!((i.id.as_str(), i.selected_dept.as_str(), i.private, i.refine, i.picks.len(), i.rejected.len()), ("send-1", "tech", true, true, 1, 1));
    assert!(i.front.as_ref().is_some_and(|f| f.serial && !f.no_brief && f.no_intent));
    assert!(i.replies.front.as_ref().is_some_and(|r| r.decide.ok && r.decide.ms == 5 && r.brief.as_ref().is_some_and(|b| !b.ok)));
    assert_eq!(i.replies.refine.map(|r| r.ms), Some(42));
}

fn laned() -> Fake {
    Fake { lanes: LANES.clone(), ..Fake::new() }
}

fn lane_of(p: &Prepared) -> Option<&str> {
    p.intent_lane.as_ref().map(|l| l.id.as_str())
}

#[test]
fn a_first_message_takes_its_lane_and_the_ledger_keeps_it_on_this_computer_only() {
    let deps = laned();
    let p = done(run(&input(&json!({ "raw": "fix the broken page" })), &deps));
    assert_eq!(lane_of(&p), Some("fix"));
    assert_eq!(p.intent_lane.as_ref().unwrap().choices.len(), 11);
    let top = p.lane_scores.iter().max_by_key(|s| s.score).unwrap();
    assert_eq!((p.lane_scores.len(), top.id.as_str()), (11, "fix"), "the page sees what decided it");
    assert!(p.prompt.contains("- Reproduce it first"), "{}", p.prompt);
    // Nobody asked for a plan, so the pack's default plan route gives way to the work.
    assert_eq!((p.route.as_deref(), p.plan), (Some("do"), false));
    let line = deps.records.borrow()[0].clone();
    assert_eq!((line.intent.as_deref(), line.lane.as_deref()), (Some("fix"), Some("work")));
    let sent = serde_json::to_string(&crate::gate::sync::upload_of(&line, "abdout")).unwrap();
    assert!(!sent.contains("intent"), "{sent}");
}

#[test]
fn a_plan_is_made_only_when_the_words_or_the_person_ask_for_it() {
    let run_of = |raw: &str, picked: bool| {
        let p = done(run(&input(&json!({ "raw": raw, "routePicked": picked })), &Fake::new()));
        (p.route.unwrap_or_default(), p.plan)
    };
    let (work, plan) = (("do".to_owned(), false), ("plan".to_owned(), true));
    for raw in ["hi", "fix the header on the home page", "the payment plan page is wrong", "أصلح صفحة الدفع", "راجع خطة الدفع"] {
        assert_eq!(run_of(raw, false), work, "{raw}");
        assert_eq!(run_of(raw, true), plan, "the route picked by hand stands: {raw}");
    }
    for raw in ["plan the new admission page", "please plan the release", "make a plan for the week", "ضع خطة للأسبوع", "خطط لصفحة القبول"] {
        assert_eq!(run_of(raw, false), plan, "{raw}");
    }
}

#[test]
fn unsure_a_later_message_a_command_and_a_filled_formula_have_no_lane() {
    let plain = done(run(&input(&json!({ "raw": "something about the quarter" })), &Fake::new()));
    for over in [
        json!({ "raw": "something about the quarter" }),
        json!({ "raw": "fix the broken page", "mode": "record" }),
        json!({ "raw": "/fix the broken page" }),
        json!({ "raw": "## Task\nfix the broken page\n\n## Context\n- x" }),
    ] {
        let p = done(run(&input(&over), &laned()));
        assert_eq!(lane_of(&p), None, "{over}");
        assert!(!p.prompt.contains("Reproduce it first"), "{over}");
    }
    let unsure = done(run(&input(&json!({ "raw": "something about the quarter" })), &laned()));
    assert_eq!((unsure.prompt, unsure.route), (plain.prompt, plain.route));
}

#[test]
fn a_brief_that_is_already_a_formula_still_gets_the_lanes_lines() {
    let brief = "## Task\nFix the page\n\n## Context\n- web";
    // The refine answers in the formula's headings.
    let over = json!({ "raw": "the broken bug", "refine": true, "replies": { "refine": { "text": brief, "ms": 1 } } });
    let p = done(run(&input(&over), &Fake { tweak: Some(|g| g.loose = true), ..laned() }));
    assert_eq!(lane_of(&p), Some("fix"));
    assert!(p.refined);
    assert!(p.prompt.starts_with(brief), "{}", p.prompt);
    assert!(p.prompt.ends_with("Say so plainly if it cannot be reproduced."), "{}", p.prompt);
}

#[test]
fn a_route_the_person_picked_stands_and_the_lane_still_says_its_lines() {
    let deps = laned();
    let p = done(run(&input(&json!({ "raw": "fix the broken page", "routePicked": true })), &deps));
    assert_eq!((lane_of(&p), p.route.as_deref()), (Some("fix"), Some("plan")));
    assert!(p.prompt.contains("- Reproduce it first"), "{}", p.prompt);
}

#[test]
fn a_matched_formula_names_the_lane_and_keeps_its_own_route_and_steps() {
    let matched: fn(&mut Gate) = |g| (g.formula, g.route, g.mode) = (Some("tech.web.fix".to_owned()), Some("mine".to_owned()), Some("auto".to_owned()));
    let over = json!({ "raw": "fix the broken page" });
    let p = done(run(&input(&over), &Fake { tweak: Some(matched), ..laned() }));
    let without = done(run(&input(&over), &Fake { tweak: Some(matched), ..Fake::new() }));
    assert_eq!(lane_of(&p), Some("fix"));
    assert_eq!((p.route.as_deref(), p.plan), (Some("mine"), false));
    assert_eq!(p.prompt, without.prompt);
}

/// The first step of a send with a reader: what it wants asked.
fn asked(over: &Value, deps: &Fake) -> Option<bool> {
    let mut base = json!({ "front": { "name": "haiku" } });
    for (k, v) in over.as_object().unwrap() {
        base[k] = v.clone();
    }
    match run(&input(&base), deps) {
        Step::Front { ask } => Some(ask.want_intent),
        Step::Done { .. } => None,
        other @ Step::Refine { .. } => panic!("{other:?}"),
    }
}

#[test]
fn the_reader_is_asked_for_a_lane_only_when_the_words_leave_it_unsure() {
    let quarter = json!({ "raw": OPEN });
    assert_eq!(asked(&quarter, &laned()), Some(true));
    assert_eq!(asked(&quarter, &Fake::new()), Some(false), "no table");
    assert_eq!(asked(&json!({ "raw": "fix the broken page" }), &laned()), Some(false), "the words are clear");
    assert_eq!(asked(&json!({ "raw": OPEN, "front": { "name": "local", "noIntent": true } }), &laned()), Some(false), "this computer only");
    assert_eq!(asked(&json!({ "raw": OPEN, "front": null }), &laned()), None, "the setting is off");
    for raw in ["/quarter something", "## Task\nx\n\n## Context\ny"] {
        assert_ne!(asked(&json!({ "raw": raw }), &laned()), Some(true), "{raw}");
    }
    assert_eq!(asked(&json!({ "raw": OPEN, "mode": "record" }), &laned()), None);
}

#[test]
fn a_placed_department_still_asks_and_a_matched_formula_has_no_lane_to_ask_for() {
    let placed = Fake { tweak: Some(|g| (g.dept, g.loose) = (Some("tech".to_owned()), false)), ..laned() };
    assert_eq!(asked(&json!({ "raw": OPEN }), &placed), Some(true));
    let formula = Fake { tweak: Some(|g| (g.dept, g.formula, g.loose) = (Some("tech".to_owned()), Some("tech.fix".to_owned()), false)), ..laned() };
    assert_eq!(asked(&json!({ "raw": OPEN }), &formula), None);
}

/// A send whose readers have answered: the decision is unsure, and `intent` is what came back for the lane.
fn answered(raw: &str, intent: &Value) -> Prepared {
    let front = json!({ "decide": decide(&json!({})), "intent": intent });
    done(run(&input(&json!({ "raw": raw, "front": { "name": "haiku" }, "replies": { "front": front } })), &laned()))
}

fn named(id: &str) -> Value {
    json!({ "ok": true, "op": "intent", "intent": id, "ms": 3 })
}

#[test]
fn a_lane_the_reader_named_is_applied_like_one_the_words_gave() {
    let p = answered(OPEN, &named("fix"));
    assert_eq!(lane_of(&p), Some("fix"));
    assert_eq!(p.intent_lane.as_ref().unwrap().choices.len(), 11);
    assert!(p.prompt.contains("- Reproduce it first"), "{}", p.prompt);
    assert_eq!((p.route.as_deref(), p.plan), (Some("do"), false), "plan mode only when asked for");
    assert_eq!(p.line.and_then(|l| l.intent).as_deref(), Some("fix"));
    assert_eq!(lane_of(&answered("fix the broken page", &named("write"))), Some("fix"), "the words win");
}

#[test]
fn no_usable_lane_from_the_reader_is_the_send_as_it_was_and_nobody_is_asked_again() {
    let plain = done(run(&input(&json!({ "raw": OPEN, "front": { "name": "haiku" }, "replies": { "front": { "decide": decide(&json!({})) } } })), &Fake::new()));
    for intent in [named("unsure"), named("chat"), json!({ "ok": false, "reason": "timeout", "ms": 12000 }), json!(null)] {
        let p = answered(OPEN, &intent);
        assert_eq!(lane_of(&p), None, "{intent}");
        assert_eq!((&p.prompt, &p.route), (&plain.prompt, &plain.route), "{intent}");
    }
}

#[test]
fn a_lane_carries_the_model_the_person_saved_for_it() {
    let saved = LaneModels::from([("fix".to_owned(), LaneModel { model: Some(LaneModelName::Sonnet), effort: Some(LaneEffort::Low) })]);
    let deps = Fake { lane_models: saved, ..laned() };
    let p = done(run(&input(&json!({ "raw": "fix the broken page" })), &deps));
    let lane = p.intent_lane.unwrap();
    let choice = lane.choices.iter().find(|c| c.id == lane.id).unwrap();
    assert_eq!((lane.id.as_str(), choice.model.as_deref(), choice.effort.as_deref()), ("fix", Some("sonnet"), Some("low")));
}

#[test]
fn a_preview_names_the_lane_and_its_scores_as_a_send_would() {
    // Exactly what Docs sends (docs/preview.ts previewInput): a full first message in preview mode.
    let sent = |preview: bool| done(run(&input(&json!({ "raw": "fix the broken page", "preview": preview })), &laned()));
    let (shown, real) = (sent(true), sent(false));
    assert_eq!(lane_of(&shown), Some("fix"));
    assert_eq!(shown.lane_scores.len(), 11);
    assert_eq!((lane_of(&shown), &shown.lane_scores, &shown.route), (lane_of(&real), &real.lane_scores, &real.route));
    assert!(shown.line.is_none(), "a preview leaves no line");
}

#[test]
fn the_front_layer_is_not_asked_in_a_department_a_repo_brings() {
    let asks = |dept: &str| !matches!(run(&input(&json!({ "front": { "name": "fake" }, "raw": OPEN, "selectedDept": dept })), &Fake::new()), Step::Done { .. });
    assert!(asks("tech"));
    assert!(!asks("studio"));
}

#[test]
fn the_words_as_typed_go_beside_the_corrected_ones_once_on_every_path() {
    let formula: fn(&mut Gate) = |g| g.formula = Some("tech.page.fix".to_owned());
    for (over, tweak) in [(json!({}), None), (json!({}), Some(formula)), (json!({ "mode": "record" }), None), (json!({ "lang": "ar" }), None)] {
        let p = done(run(&input(&over), &Fake { tweak, ..Fake::new() }));
        assert_eq!(p.prompt.matches("fix the promt page").count(), 1, "{over}: {}", p.prompt);
        assert!(p.prompt.contains("fix the prompt page") && p.prompt.ends_with("fix the promt page"), "{over}: {}", p.prompt);
    }
    // Nothing was corrected: nothing is said twice.
    let p = done(run(&input(&json!({ "raw": "fix the  page now" })), &Fake::new()));
    assert!(!p.prompt.contains(TYPED), "{}", p.prompt);
}

#[test]
fn a_form_is_used_only_when_a_formula_matched_and_a_greeting_goes_as_it_is() {
    let formula: fn(&mut Gate) = |g| g.formula = Some("tech.page.fix".to_owned());
    assert!(done(run(&input(&json!({})), &Fake { tweak: Some(formula), ..Fake::new() })).prompt.contains("## Task"));
    assert!(!done(run(&input(&json!({})), &Fake::new())).prompt.contains("## "));
    assert_eq!(done(run(&input(&json!({ "raw": "hey" })), &Fake::new())).prompt, "hey");
}

#[test]
fn a_weak_guess_moves_nobody_unless_it_makes_the_run_private() {
    let weak: fn(&mut Gate) = |g| (g.dept, g.used_dept, g.why) = (Some("video".into()), "video".into(), vec!["learned".into()]);
    let strong: fn(&mut Gate) = |g| (g.dept, g.used_dept, g.why) = (Some("video".into()), "video".into(), vec!["learned".into(), "video".into()]);
    let named: fn(&mut Gate) = |g| (g.dept, g.used_dept, g.why, g.formula) = (Some("video".into()), "video".into(), vec!["learned".into()], Some("video.make".into()));
    let to = |tweak| done(run(&input(&json!({ "route": "do" })), &Fake { tweak: Some(tweak), ..Fake::new() }));
    let p = to(weak);
    assert_eq!((p.department, p.gate.used_dept.as_str(), p.route.as_deref()), (None, "tech", Some("do")));
    assert_eq!(to(strong).department.as_deref(), Some("video"));
    assert_eq!(to(named).department.as_deref(), Some("video"));
}
