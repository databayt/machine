use serde_json::Value;

use super::*;

/// What the page answered for each symptom (`keywords.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("keywords.fixture.json");

#[test]
fn keywords_match_the_page() {
    let rows: Vec<Value> = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    assert_eq!(rows.len(), 24);
    for r in &rows {
        let input = r["input"].as_str().expect("input");
        let want: Vec<&str> = r["expect"].as_array().expect("expect").iter().map(|w| w.as_str().expect("word")).collect();
        assert_eq!(derive_keywords(input), want, "{input:?}");
    }
}
