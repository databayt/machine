use serde_json::json;

use super::*;

#[test]
fn a_link_request_is_empty_or_international_digits() {
    assert_eq!(pair_body(None).unwrap(), json!({}));
    assert_eq!(pair_body(Some("  ")).unwrap(), json!({}));
    for typed in ["+250 700-000-000", "00250700000000", "250700000000"] {
        assert_eq!(pair_body(Some(typed)).unwrap(), json!({ "number": "250700000000" }));
    }
    for typed in ["0700000000", "12345", "2507000000000000", "call me"] {
        assert!(pair_body(Some(typed)).is_err(), "{typed}");
    }
}

#[test]
fn the_answer_keeps_only_what_the_screen_shows() {
    let p = parse_pair(r#"{"pair":{"state":"connecting","code":"ABCD1234","qr":"data:image/png;base64,iVBO","extra":1}}"#);
    assert_eq!((p.state.as_str(), p.code.as_str()), ("connecting", "ABCD1234"));
    assert!(p.qr.starts_with("data:image/"));
    let bad = parse_pair(r#"{"pair":{"state":"odd","code":"2@payload","qr":"https://x/y.png"}}"#);
    assert_eq!(bad, LinePair { state: "unknown".to_owned(), ..LinePair::default() });
    assert_eq!(parse_pair("not json").state, "unknown");
}
