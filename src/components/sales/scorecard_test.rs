use serde_json::Value;

use super::*;

/// What the page answered for each case (`scorecard.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("scorecard.fixture.json");

#[test]
fn the_scorecard_matches_the_page() {
    let f: Value = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    let cases = f["cases"].as_array().expect("cases");
    assert_eq!(cases.len(), 4);
    for c in cases {
        let programs: Vec<FundingProgram> = c["programs"].as_array().expect("programs").iter().map(|p| FundingProgram { in_wave: p["inWave"].as_bool().expect("flag"), status: p["status"].as_str().expect("status").to_owned(), ..FundingProgram::default() }).collect();
        let n = |k: &str| u32::try_from(c["wave"][k].as_u64().expect(k)).expect("fits");
        assert_eq!(scorecard(&programs), Scorecard { submitted: n("submitted"), interview: n("interview"), accepted: n("accepted"), claimed: n("claimed") }, "{c}");
    }
}

#[test]
fn a_state_carries_its_scorecard() {
    let state = FundingState { programs: vec![FundingProgram { in_wave: true, status: "SUBMITTED".to_owned(), ..FundingProgram::default() }], ..FundingState::default() };
    assert_eq!(scored(state).scorecard.submitted, 1);
}
