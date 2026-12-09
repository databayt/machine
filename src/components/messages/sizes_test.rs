use serde_json::Value;

use super::*;

/// What the page's `sizeText` answered (`sizes.fixture.json`, recorded before it moved here).
const FIXTURE: &str = include_str!("sizes.fixture.json");

#[test]
fn sizes_match_the_page() {
    let cases: Vec<Value> = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    assert_eq!(cases.len(), 17);
    for c in &cases {
        let bytes = c["bytes"].as_u64().expect("bytes");
        assert_eq!(size_text(bytes), c["text"].as_str().expect("text"), "{bytes} bytes");
    }
}
