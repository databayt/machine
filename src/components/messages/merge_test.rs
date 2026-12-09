use serde_json::Value;

use super::*;

/// What the page's `mergePages` and `threadsAcross` answered (`threads.fixture.json`, recorded before they moved here).
const FIXTURE: &str = include_str!("threads.fixture.json");

#[test]
fn merges_match_the_page() {
    let f: Value = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    let cases = f["merges"].as_array().expect("merges");
    assert_eq!(cases.len(), 6);
    for c in cases {
        let name = c["name"].as_str().expect("name");
        let parts: Vec<Part> = serde_json::from_value(c["parts"].clone()).expect("parts");
        let got = merge_pages(parts);
        let want = &c["expect"];
        let rows: Vec<(String, String, u64)> = got.items.iter().map(|r| (r.address.clone(), r.folder.clone(), u64::from(r.summary.uid))).collect();
        let want_rows: Vec<(String, String, u64)> = want["items"]
            .as_array()
            .expect("items")
            .iter()
            .map(|r| (r[0].as_str().expect("address").to_owned(), r[1].as_str().expect("folder").to_owned(), r[2].as_u64().expect("uid")))
            .collect();
        assert_eq!(rows, want_rows, "{name}: rows");
        assert_eq!(u64::from(got.total), want["total"].as_u64().expect("total"), "{name}: total");
        assert_eq!(got.has_more, want["hasMore"].as_bool().expect("hasMore"), "{name}: hasMore");
        let ts = want["threads"].as_array().expect("threads");
        assert_eq!(got.threads.len(), ts.len(), "{name}: conversations");
        for (t, w) in got.threads.iter().zip(ts) {
            assert_eq!(t.latest.address, w["address"].as_str().expect("address"), "{name}: mailbox");
            assert_eq!(t.latest.folder, w["folder"].as_str().expect("folder"), "{name}: folder");
            let w_uids: Vec<u64> = w["uids"].as_array().expect("uids").iter().map(|u| u.as_u64().expect("uid")).collect();
            let g_uids: Vec<u64> = t.items.iter().map(|m| u64::from(m.summary.uid)).collect();
            assert_eq!(g_uids, w_uids, "{name}: members");
            assert_eq!(u64::from(t.unread), w["unread"].as_u64().expect("unread"), "{name}: unread");
            assert_eq!(t.has_attachments, w["hasAttachments"].as_bool().expect("flag"), "{name}: attachments");
        }
    }
}

#[test]
fn nothing_merges_to_nothing() {
    let got = merge_pages(Vec::new());
    assert!(got.items.is_empty() && got.threads.is_empty());
    assert_eq!((got.total, got.has_more), (0, false));
}
