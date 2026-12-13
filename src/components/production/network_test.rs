use serde_json::json;

use super::network::{ToolReady, check_graph, parse_tools};

#[test]
fn a_graph_needs_stages_and_routes() {
    assert!(check_graph(&json!({ "stages": [], "routes": {} })).is_some());
    assert!(check_graph(&json!({ "stages": [] })).is_none());
    assert!(check_graph(&json!({ "stages": {}, "routes": {} })).is_none());
    assert!(check_graph(&json!([1])).is_none());
}

#[test]
fn tools_are_ready_only_when_set_up() {
    let raw = json!([
        { "id": "higgs", "status": "ready", "price": "x" },
        { "id": "fal", "status": "not set up" },
        { "id": "  " },
        { "status": "ready" },
        7
    ]);
    assert_eq!(
        parse_tools(&raw),
        vec![ToolReady { id: "higgs".to_owned(), ready: true }, ToolReady { id: "fal".to_owned(), ready: false }]
    );
    assert_eq!(parse_tools(&json!({ "tools": [] })), Vec::<ToolReady>::new());
}
