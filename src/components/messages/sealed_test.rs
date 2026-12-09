use serde_json::Value;

use super::*;

/// What the page's `readerDoc` answered (`sealed.fixture.json`, recorded before it moved here).
const FIXTURE: &str = include_str!("sealed.fixture.json");

#[test]
fn documents_match_the_page() {
    let cases: Vec<Value> = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    assert_eq!(cases.len(), 4);
    for c in &cases {
        let html = c["html"].as_str().expect("html");
        let doc = reader_doc(html, c["allowRemote"].as_bool().expect("allowRemote"));
        assert_eq!(doc, c["doc"].as_str().expect("doc"), "{html}");
    }
}

#[test]
fn the_document_is_sealed() {
    let doc = reader_doc("<p>مرحبا</p>", false);
    assert!(doc.contains("<div dir=\"auto\"><p>مرحبا</p></div>"));
    assert!(doc.contains("default-src 'none'"));
    assert!(doc.contains("img-src data:;"));
    assert!(!doc.to_lowercase().contains("<script"));
    assert!(doc.contains("<base target=\"_blank\">"));
    assert!(reader_doc("x", true).contains("img-src data: https: http:;"));
}
