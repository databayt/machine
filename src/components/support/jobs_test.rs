use serde_json::Value;

use super::*;

/// What the page answered for each run (`trial.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("trial.fixture.json");

#[test]
fn tones_match_the_page() {
    let f: Value = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    let rows = f["tones"].as_array().expect("tones");
    assert_eq!(rows.len(), 15);
    for r in rows {
        let (status, human) = (r["status"].as_str().expect("status"), r["needsHuman"].as_bool().expect("needsHuman"));
        assert_eq!(serde_json::to_value(job_tone(status, human)).expect("tone"), r["tone"], "{status} {human}");
    }
}
