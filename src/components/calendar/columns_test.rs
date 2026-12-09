use serde_json::Value;

use super::*;

/// What the page's `eventsOn`, `spanOf`, `clipToDay` and `layoutDay` answered for each case (`columns.fixture.json`,
/// recorded before they moved here), across clock changes and zones a day ahead and a day behind.
const FIXTURE: &str = include_str!("columns.fixture.json");

#[test]
fn columns_match_the_page() {
    let f: Value = serde_json::from_str(FIXTURE).expect("fixture is JSON");
    let min_len = u32::try_from(f["minLength"].as_u64().expect("minLength")).expect("small");
    let cases = f["cases"].as_array().expect("cases");
    assert_eq!(cases.len(), 22);
    for c in cases {
        let name = c["name"].as_str().expect("name");
        let events: Vec<CalEvent> = serde_json::from_value(c["events"].clone()).expect("events");
        let days: Vec<String> = serde_json::from_value(c["days"].clone()).expect("days");
        let got = columns(&events, &days, c["zone"].as_str().expect("zone"), min_len);
        let want = c["expect"].as_array().expect("expect");
        assert_eq!(got.len(), want.len(), "{name}: days");
        for (g, w) in got.iter().zip(want) {
            assert_eq!(g.day, w["day"].as_str().expect("day"), "{name}");
            let slots = serde_json::to_value(&g.slots).expect("slots");
            assert_eq!(slots, w["slots"], "{name}: {}", g.day);
        }
    }
}

#[test]
fn an_unknown_zone_reads_as_utc_and_a_bad_day_is_empty() {
    let ev: CalEvent = serde_json::from_value(serde_json::json!({
        "uid": "u", "calendar": "/c/", "href": "/c/u.ics", "etag": null, "title": "t", "location": "", "description": "",
        "start": "2026-12-20T09:00:00Z", "end": "2026-12-20T10:00:00Z", "allDay": false, "zone": "", "recurring": false,
        "complex": false, "cancelled": false, "organizer": null, "guests": [], "mine": null
    }))
    .expect("event");
    let got = columns(&[ev], &["2026-12-20".to_owned(), "nope".to_owned()], "Not/AZone", 20);
    assert_eq!(got[0].slots.len(), 1);
    assert_eq!((got[0].slots[0].start_min, got[0].slots[0].end_min), (540, 600));
    assert_eq!(got[1].slots, []);
}
