use serde_json::Value;

use super::*;

/// What the page's `replyDraft`, `replyAllDraft`, `forwardDraft` and the subject helpers answered (`drafts.fixture.json`,
/// recorded before they moved here; each case carries the date text the page had formatted).
const FIXTURE: &str = include_str!("drafts.fixture.json");

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("fixture is JSON")
}

#[test]
fn drafts_match_the_page() {
    let f = fixture();
    let cases = f["drafts"].as_array().expect("drafts");
    assert_eq!(cases.len(), 42);
    for c in cases {
        let name = c["name"].as_str().expect("name");
        let kind: DraftKind = serde_json::from_value(c["kind"].clone()).expect("kind");
        let message: Quoted = serde_json::from_value(c["message"].clone()).expect("message");
        let got = draft_of(kind, &message, c["own"].as_str().expect("own"), c["stamp"].as_str().expect("stamp"));
        assert_eq!(serde_json::to_value(got).expect("draft"), c["expect"], "{name}");
    }
}

#[test]
fn subjects_match_the_page() {
    let f = fixture();
    let cases = f["subjects"].as_array().expect("subjects");
    assert_eq!(cases.len(), 14);
    for c in cases {
        let input = c["input"].as_str().expect("input");
        assert_eq!(reply_subject(input), c["reply"].as_str().expect("reply"), "reply {input:?}");
        assert_eq!(forward_subject(input), c["forward"].as_str().expect("forward"), "forward {input:?}");
    }
}
