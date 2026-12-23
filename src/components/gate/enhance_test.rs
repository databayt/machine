use serde_json::Value;

use super::{
    enhance::{Extras, RESTATE, enhance},
    facts::{CategoryFacts, GateFacts, PackFacts, TaskFacts},
    formula::{is_loose, parse_formula},
    testkit::{self, CATEGORIES, PACKS, json, pack_json, parity_gate, parity_task},
};

fn strings(v: &Value) -> Vec<String> {
    v.as_array().map(|a| a.iter().map(|s| s.as_str().unwrap().to_owned()).collect()).unwrap_or_default()
}

#[test]
fn the_prompt_is_the_page_prompt_for_every_recorded_case() {
    let cases = json(include_str!("enhance.fixture.json"));
    let cases = cases.as_array().expect("cases");
    assert!(cases.len() > 200);
    let mut bless = testkit::Bless::new("enhance");
    for (n, c) in cases.iter().enumerate() {
        let gate: GateFacts = serde_json::from_value(parity_gate(&c["gate"])).unwrap();
        let pack: Option<PackFacts> = match &c["pack"] {
            Value::Null => None,
            p => Some(serde_json::from_value(p.get("fixture").map_or_else(|| p["inline"].clone(), |d| pack_json(d.as_str().unwrap()))).unwrap()),
        };
        let task: Option<TaskFacts> = (!c["task"].is_null()).then(|| serde_json::from_value(parity_task(&c["task"])).unwrap());
        let category: Option<CategoryFacts> = match &c["category"] {
            Value::Null => None,
            k => k.get("fixture").map_or_else(
                || Some(serde_json::from_value(k["inline"].clone()).unwrap()),
                |id| CATEGORIES["categories"].as_array().unwrap().iter().find(|x| x["id"] == *id).map(|x| serde_json::from_value(x.clone()).unwrap()),
            ),
        };
        let (refs, picked) = (strings(&c["refs"]), strings(&c["picked"]));
        let out = enhance(&gate, pack.as_ref(), c["lang"] == "ar", Extras { task: task.as_ref(), category: category.as_ref(), refs: &refs, picked: &picked, ..Extras::default() });
        assert!(out.ends_with(&format!("\n\n{RESTATE}")));
        if bless.keep(Value::String(out.clone()), out == c["out"].as_str().unwrap()) {
            continue;
        }
        assert_eq!(out, c["out"].as_str().unwrap(), "case {n}: {c}");
    }
    bless.write();
}

#[test]
fn a_formula_is_cut_at_its_five_headings_as_the_page_cuts_it() {
    let f = json(include_str!("formula.fixture.json"));
    for c in f["parse"].as_array().unwrap() {
        let got = parse_formula(c["src"].as_str().unwrap()).map(|s| serde_json::json!({ "heads": s.heads, "bodies": s.bodies }));
        assert_eq!(got.unwrap_or(Value::Null), c["out"], "{:?}", c["src"]);
    }
}

#[test]
fn a_text_is_loose_as_the_page_counts_it() {
    let f = json(include_str!("formula.fixture.json"));
    for c in f["loose"].as_array().unwrap() {
        assert_eq!(is_loose(c["corrected"].as_str().unwrap(), c["dept"].as_str()), c["out"].as_bool().unwrap(), "{:?}", c["corrected"]);
    }
}

#[test]
fn every_live_formula_keeps_the_five_heading_shape_so_the_gate_fills_it() {
    for p in PACKS.as_array().unwrap() {
        for f in p["formulas"].as_array().unwrap() {
            assert!(parse_formula(f["body"].as_str().unwrap()).is_some(), "{} {}", p["department"], f["id"]);
        }
    }
}
