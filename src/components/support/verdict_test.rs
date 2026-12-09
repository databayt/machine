use serde_json::Value;

use super::*;

/// What the page answered for each case (`verdict.fixture.json`, recorded from `pure.ts` before it moved here).
const FIXTURE: &str = include_str!("verdict.fixture.json");

#[test]
fn hard_reasons_are_the_pages() {
    let f: Value = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    let hard: Vec<&str> = f["hard"].as_array().expect("hard").iter().map(|x| x.as_str().expect("word")).collect();
    assert_eq!(hard, HARD_REASONS);
}

#[test]
fn previews_match_the_page() {
    let f: Value = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    let rows = f["previews"].as_array().expect("previews");
    assert_eq!(rows.len(), 28);
    for r in rows {
        let got = preview_verdict(r["ready"].as_bool().expect("ready"), r["reason"].as_str());
        assert_eq!(serde_json::to_value(got).expect("verdict"), r["expect"], "{r}");
    }
}

#[test]
fn apply_gates_match_the_page() {
    let f: Value = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    let rows = f["dries"].as_array().expect("dries");
    assert_eq!(rows.len(), 8);
    for r in rows {
        let live = u32::try_from(r["liveClasses"].as_u64().expect("live")).expect("small");
        let got = apply_gate(r["ok"].as_bool().expect("ok"), r["hash"].as_str(), r["windowOpen"].as_bool().expect("window"), live);
        // The page said `{ ok, hash }` or `{ ok: false, why }`; the type here says `{ state, hash }` or `{ state, why }`.
        let want = &r["expect"];
        let got = serde_json::to_value(got).expect("gate");
        let open = want["ok"] == true;
        assert_eq!(got["state"], if open { "open" } else { "shut" }, "{r}");
        assert_eq!(&got[if open { "hash" } else { "why" }], &want[if open { "hash" } else { "why" }], "{r}");
    }
}
