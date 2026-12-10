use super::{
    ledger::{Line, Stages},
    line::{LineExtras, new_line},
    testkit::{self, gate_of, json, parity_gate},
};

#[test]
fn the_ledger_line_is_the_page_line_for_every_recorded_case() {
    let cases = json(include_str!("line.fixture.json"));
    let cases = cases.as_array().unwrap();
    assert!(cases.len() > 100);
    let mut bless = testkit::Bless::new("line");
    for c in cases {
        let gate = gate_of(&parity_gate(&c["gate"]));
        let o = &c["opts"];
        let assumptions: Vec<String> = o["assumptions"].as_array().map(|a| a.iter().map(|s| s.as_str().unwrap().to_owned()).collect()).unwrap_or_default();
        let stages: Option<Stages> = o.get("stages").map(|s| serde_json::from_value(s.clone()).unwrap());
        let got = new_line(&gate, &LineExtras { id: o["id"].as_str().unwrap(), enhanced: o["enhanced"].as_str().unwrap(), category: o["category"].as_str(), assumptions: &assumptions, refined: o["refined"].as_bool().unwrap_or(false), stages });
        let want: Line = serde_json::from_value(c["out"].clone()).unwrap();
        if bless.keep(serde_json::to_value(&got).unwrap(), got == want) {
            continue;
        }
        assert_eq!(got, want, "{c}");
    }
    bless.write();
}
