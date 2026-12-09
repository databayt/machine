use serde_json::{Value, json};

use super::stage::{Applying, Outcome, Plan, Replies, SourceInfo, apply, brief_text, gate_left_open, plan, route_for};
use crate::{
    gate::{
        facts::PackFacts,
        testkit::{self, PACKS, gate_of, parity_gate, same},
    },
    intent::read::Gate,
};

fn packs(only: &Value) -> Vec<PackFacts> {
    PACKS.as_array().unwrap().iter().filter(|p| only.as_array().is_none_or(|l| l.iter().any(|d| *d == p["department"]))).map(|p| serde_json::from_value(p.clone()).unwrap()).collect()
}

/// The gate as if this department had been chosen by hand, the way the fixture's generator made it.
fn rerun_gate(base: &Value, dept: &str, kind: &str) -> Option<Gate> {
    if kind == "throw" {
        return None;
    }
    let mut g = base.clone();
    g["usedDept"] = json!(dept);
    g["why"] = json!(["kw:x"]);
    if kind == "formula" {
        let pk = testkit::pack_json(dept);
        if let Some(f) = pk["formulas"].as_array().and_then(|a| a.iter().find(|f| f["route"].as_str().is_some_and(|r| !r.is_empty()))) {
            g["formula"] = f["id"].clone();
            g["route"] = pk["default_route"].clone();
            g["mode"] = json!("plan");
        }
    }
    Some(gate_of(&g))
}

fn gate_json(g: &Gate) -> Value {
    serde_json::to_value(g).unwrap()
}

/// The outcome in the page's shape, the gate as what differs from `base`.
fn shown(o: &Outcome, base: &Gate) -> Value {
    let (kind, gate, extra): (&str, &Gate, Value) = match o {
        Outcome::Run { gate, brief, note } => ("run", gate, json!({ "brief": brief, "note": note })),
        Outcome::Answer { gate, reply, note } => ("answer", gate, json!({ "reply": reply, "note": note })),
        Outcome::Split { gate, note } => ("split", gate, json!({ "note": note })),
    };
    let (now, was) = (gate_json(gate), gate_json(base));
    let diff: serde_json::Map<String, Value> = now.as_object().unwrap().iter().filter(|(k, v)| !same(v, &was[k.as_str()])).map(|(k, v)| (k.clone(), v.clone())).collect();
    let mut out = extra;
    out["kind"] = json!(kind);
    out["gate"] = Value::Object(diff);
    out
}

#[test]
fn the_front_layer_does_with_the_answers_what_the_page_did_for_every_recorded_case() {
    let f: Value = testkit::json(include_str!("stage.fixture.json"));
    let (mut asked, mut applied) = (0, 0);
    for c in f["cases"].as_array().unwrap() {
        let mut base = parity_gate(&json!({ "parity": c["gate"] }));
        if let Some(over) = c["gateOver"].as_str() {
            base["corrected"] = json!(over);
        }
        let gate = gate_of(&base);
        let source: SourceInfo = serde_json::from_value(c["source"].clone()).unwrap();
        let want_brief = c["wantBrief"].as_bool().unwrap();
        let want_asked = !c["asked"].as_array().unwrap().is_empty();
        let all = packs(&c["packs"]);
        let got = match plan(&gate, Some(&source), want_brief) {
            Plan::Done(o) => {
                assert!(!want_asked, "the page asked, this did not: {c}");
                o
            }
            Plan::Ask(ask) => {
                asked += 1;
                assert!(want_asked, "the page did not ask, this would: {c}");
                // a brief is only wanted when the page wanted one and the reader writes one
                assert_eq!(ask.want_brief, want_brief && !source.no_brief);
                assert_eq!(ask.text, gate.corrected.trim());
                let replies: Replies = serde_json::from_value(c["replies"].clone()).unwrap();
                let original = c["original"].as_str().unwrap();
                let ar = c["lang"] == "ar" || original.chars().any(|ch| ('\u{600}'..='\u{6ff}').contains(&ch));
                let (rerun, split) = (c["rerun"].as_str().unwrap(), c["split"] == json!(true));
                let mut seen = Vec::new();
                let ctx = Applying { gate: &gate, packs: &all, original, has_refs: c["hasRefs"].as_bool().unwrap(), ar, source: &source, replies: &replies };
                let out = apply(
                    &ctx,
                    &mut |dept| {
                        seen.push(dept.to_owned());
                        rerun_gate(&base, dept, rerun)
                    },
                    &mut |_| split,
                );
                assert_eq!(Value::from(seen), c["rerunSeen"], "{c}");
                applied += 1;
                out
            }
        };
        let want = &c["out"];
        let have = shown(&got, &gate);
        assert!(same(&have, want), "\nhave {have}\nwant {want}\ncase {c}");
    }
    assert!(asked > 100 && applied == asked, "{asked} asked");
}

#[test]
fn a_message_the_gate_placed_clearly_needs_no_reader() {
    let g = gate_of(&json!({ "dept": "tech", "formula": "f", "loose": false, "usedDept": "tech", "corrected": "fix the login bug now" }));
    assert!(!gate_left_open(&g));
    assert!(gate_left_open(&gate_of(&json!({ "dept": "tech", "formula": null, "loose": false }))));
    assert!(gate_left_open(&gate_of(&json!({ "dept": null, "formula": "f", "loose": false }))));
    assert!(gate_left_open(&gate_of(&json!({ "dept": "tech", "formula": "f", "loose": true }))));
}

#[test]
fn no_reader_means_no_note_and_the_send_is_what_it_was() {
    let g = gate_of(&json!({ "corrected": "hi", "usedDept": "tech", "loose": true }));
    let Plan::Done(Outcome::Run { note, brief, .. }) = plan(&g, None, true) else { panic!("run on") };
    assert!(note.is_none() && brief.is_none());
}

#[test]
fn a_route_is_found_by_its_meaning() {
    let tech: PackFacts = serde_json::from_value(testkit::pack_json("tech")).unwrap();
    assert_eq!(route_for(Some(&tech), "plan").map(|r| r.id.as_str()), Some("plan"));
    assert!(route_for(None, "do").is_none());
    assert!(route_for(Some(&tech), "plan").is_some_and(|r| r.mode == "plan"));
    assert!(route_for(Some(&tech), "quick").is_none_or(|r| r.mode != "plan"));
}

#[test]
fn a_brief_reads_as_the_page_wrote_it() {
    let f: Value = testkit::json(include_str!("brief.fixture.json"));
    for c in f.as_array().unwrap() {
        let b = serde_json::from_value(c["brief"].clone()).unwrap();
        assert_eq!(brief_text(&b, c["original"].as_str().unwrap(), c["ar"].as_bool().unwrap()), c["out"].as_str().unwrap(), "{c}");
    }
}
