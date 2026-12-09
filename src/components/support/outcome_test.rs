use serde_json::Value;

use super::*;

/// What the page answered for each output (`outcome.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("outcome.fixture.json");

#[test]
fn outcomes_match_the_page() {
    let rows: Vec<Value> = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    assert_eq!(rows.len(), 21);
    for r in &rows {
        let input = r["input"].as_str().expect("input");
        let want = Outcome { ok: r["expect"]["ok"].as_bool().expect("ok"), posted: r["expect"]["posted"].as_bool().expect("posted"), detail: r["expect"]["detail"].as_str().expect("detail").to_owned() };
        assert_eq!(parse_outcome(input), want, "{input:?}");
    }
}
