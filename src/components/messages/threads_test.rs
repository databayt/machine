use serde_json::Value;

use super::*;

/// What the page's `normalizeSubject`, `hasReplyPrefix` and `threads` answered (`threads.fixture.json`, recorded before they
/// moved here).
const FIXTURE: &str = include_str!("threads.fixture.json");

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("fixture is JSON")
}

fn rows_of(v: &Value) -> Vec<MailRow> {
    serde_json::from_value(v.clone()).expect("rows")
}

fn uids(items: &[MailRow]) -> Vec<u64> {
    items.iter().map(|m| u64::from(m.summary.uid)).collect()
}

#[test]
fn subjects_match_the_page() {
    let f = fixture();
    let cases = f["subjects"].as_array().expect("subjects");
    assert_eq!(cases.len(), 28);
    for c in cases {
        let input = c["input"].as_str().expect("input");
        assert_eq!(normalize_subject(input), c["normalized"].as_str().expect("normalized"), "{input:?}");
        assert_eq!(has_reply_prefix(input), c["prefixed"].as_bool().expect("prefixed"), "{input:?}");
    }
}

#[test]
fn threads_match_the_page() {
    let f = fixture();
    let cases = f["threads"].as_array().expect("threads");
    assert_eq!(cases.len(), 16);
    for c in cases {
        let name = c["name"].as_str().expect("name");
        let got = threads(&rows_of(&c["rows"]));
        let want = c["expect"].as_array().expect("expect");
        assert_eq!(got.len(), want.len(), "{name}: how many conversations");
        for (t, w) in got.iter().zip(want) {
            let w_uids: Vec<u64> = w["uids"].as_array().expect("uids").iter().map(|u| u.as_u64().expect("uid")).collect();
            assert_eq!(uids(&t.items), w_uids, "{name}: members");
            assert_eq!(u64::from(t.key), w["key"].as_u64().expect("key"), "{name}: key");
            assert_eq!(u64::from(t.latest.summary.uid), w["latest"].as_u64().expect("latest"), "{name}: latest");
            assert_eq!(u64::from(t.unread), w["unread"].as_u64().expect("unread"), "{name}: unread");
            assert_eq!(t.has_attachments, w["hasAttachments"].as_bool().expect("flag"), "{name}: attachments");
        }
    }
}
