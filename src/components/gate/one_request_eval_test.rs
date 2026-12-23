//! Measures one request on this computer's own kun, with nothing written, asked or sent. Ignored: it needs a kun checkout.
//! `ONE_REQUEST_OUT=<file> cargo test --lib one_request_eval -- --ignored --nocapture`; `ONE_REQUEST_REPLAY=<prompts.jsonl>` adds the ledger;
//! `ONE_REQUEST_SET=kept_aside` reads the set nobody tunes against.

use serde_json::{Value, json};

use super::{formula::parse_formula, prepare::run, prepare_live::Live, prepare_types::{PrepareInput, Prepared, Step}, reader::read_request};
use crate::pack::station::{self, StationFocus};

fn prepared(row: &Value, standard: bool) -> Prepared {
    let mut wire = json!({ "raw": row["text"], "source": "typed", "selectedDept": row["selected"], "lang": "en", "mode": "full", "id": "eval", "preview": true, "standard": standard });
    if standard {
        wire["signals"] = row["signals"].clone();
    }
    let input: PrepareInput = serde_json::from_value(wire).unwrap();
    match run(&input, &Live) {
        Step::Done { prepared } => *prepared,
        other => panic!("a preview asks nobody: {other:?}"),
    }
}

/// What starts: the formula the matcher is sure of, else the gate's department.
async fn placed(row: &Value, one: bool) -> (String, Option<String>) {
    let (text, selected) = (row["text"].as_str().unwrap(), row["selected"].as_str().unwrap());
    let none = StationFocus::default();
    let m = if one { read_request(selected, text, "typed", None, &none).await } else { station::match_text(selected, text, None, &none).await };
    if m.id.is_some() && m.confidence >= 0.6 {
        return (m.dept.unwrap_or_else(|| selected.to_owned()), m.id);
    }
    (prepared(row, one).gate.used_dept, None)
}

#[tokio::test]
#[ignore = "reads this computer's kun; writes ONE_REQUEST_OUT"]
async fn one_request_eval() {
    let Ok(out) = std::env::var("ONE_REQUEST_OUT") else { return };
    let set: Value = serde_json::from_str(if std::env::var_os("ONE_REQUEST_SET").is_some() { include_str!("kept_aside.fixture.json") } else { include_str!("one_request.fixture.json") }).unwrap();
    let mut rows = Vec::new();
    for row in set["rows"].as_array().unwrap() {
        let (before, after) = (placed(row, false).await, placed(row, true).await);
        let (old, new) = (prepared(row, false), prepared(row, true));
        rows.push(json!({
            "text": row["text"], "split": row["split"], "selected": row["selected"], "want": row["want"], "kind": row["kind"],
            "before": before.0, "beforeFormula": before.1, "after": after.0, "afterFormula": after.1,
            "lane": new.intent_lane.as_ref().map(|l| l.id.clone()), "why": new.gate.why, "score": new.gate.score, "margin": new.gate.margin, "scores": new.gate.scores, "form": parse_formula(&new.prompt).is_some(), "oldPrompt": old.prompt, "newPrompt": new.prompt,
        }));
    }
    let mut replay = json!(null);
    if let Ok(path) = std::env::var("ONE_REQUEST_REPLAY") {
        let text = std::fs::read_to_string(path).unwrap();
        let (mut n, mut form, mut old_form, mut lane, mut moved) = (0, 0, 0, 0, 0);
        for l in text.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()).filter(|l| l["raw"].is_string() && l["dept"].is_string()) {
            let row = json!({ "text": l["raw"], "selected": l["dept"], "signals": {} });
            let (a, b) = (prepared(&row, false), prepared(&row, true));
            n += 1;
            old_form += i32::from(parse_formula(&a.prompt).is_some());
            form += i32::from(parse_formula(&b.prompt).is_some());
            lane += i32::from(b.intent_lane.is_some());
            moved += i32::from(a.gate.used_dept != b.gate.used_dept);
        }
        // Counts only: no text of the person's leaves the ledger.
        replay = json!({ "prompts": n, "formBefore": old_form, "formAfter": form, "lane": lane, "departmentChanged": moved });
    }
    std::fs::write(out, json!({ "rows": rows, "replay": replay }).to_string()).unwrap();
}
