use std::{fs, path::PathBuf};

use serde_json::Value;

use super::{
    lanes::*,
    types::{Approval, Wave},
};

/// 2026-12-21T00:00:00Z.
const NOW: u64 = 1_797_811_200;

fn wave(created: Option<&str>, approved: Option<&str>) -> Wave {
    Wave { created_at: created.map(str::to_owned), approved: approved.map(|at| Approval { by: "abdout".into(), at: at.into() }), ..Wave::default() }
}

fn row<'a>(rows: &'a [LaneRow], brand: &str, id: &str) -> &'a LaneRow {
    rows.iter().find(|r| r.brand == brand && r.id == id).unwrap_or_else(|| panic!("{brand}/{id}"))
}

#[test]
fn the_bundled_copy_lists_every_lane_with_what_it_needs() {
    let rows = lane_rows(LANES, &[], None, NOW);
    assert!(rows.len() >= 40);
    for r in &rows {
        assert!(["active", "waiting-for-list", "waiting-for-person", "parked"].contains(&r.state.as_str()), "{}/{}", r.brand, r.id);
        assert!(r.sender.contains('@'), "{}/{}", r.brand, r.id);
    }
    // the same id in two brands stays two lanes
    assert_ne!(row(&rows, "hogwarts", "universities"), row(&rows, "kun", "universities"));
    let schools = row(&rows, "hogwarts", "schools");
    assert_eq!((schools.state.as_str(), schools.next.as_str(), schools.daily_cap, schools.list_state.as_str()), ("active", "send", 3, "ready"));
    assert_eq!(row(&rows, "hogwarts", "groups").next, "list");
    assert_eq!(row(&rows, "hogwarts", "marketers").next, "approve");
}

#[test]
fn a_lane_without_a_record_is_not_stalled() {
    let rows = lane_rows(LANES, &[], None, NOW);
    assert!(rows.iter().all(|r| r.idle_days.is_none() && r.progress.is_none() && !r.stalled));
    // a schools lane with waves that carry no readable time is the same
    let rows = lane_rows(LANES, &[wave(None, Some("not a date"))], Some(0), NOW);
    assert!(!row(&rows, "hogwarts", "schools").stalled && row(&rows, "hogwarts", "schools").idle_days.is_none());
}

#[test]
fn only_the_schools_lane_has_a_source() {
    let rows = lane_rows(LANES, &[wave(Some("2026-12-01T07:00:00Z"), None)], Some(2), NOW);
    assert!(rows.iter().filter(|r| r.idle_days.is_some()).all(|r| r.brand == "hogwarts" && r.id == "schools"));
}

#[test]
fn sent_today_is_progress_now_and_beats_an_old_list() {
    let rows = lane_rows(LANES, &[wave(Some("2026-11-01T07:00:00Z"), Some("2026-11-02T07:00:00Z"))], Some(1), NOW);
    let s = row(&rows, "hogwarts", "schools");
    assert_eq!((s.idle_days, s.progress.as_deref(), s.stalled), (Some(0), Some("sent-today"), false));
}

#[test]
fn the_newest_list_event_counts_and_names_what_it_was() {
    let waves = [wave(Some("2026-12-10T07:00:00Z"), Some("2026-12-12T09:00:00Z")), wave(Some("2026-12-14T07:00:00Z"), None)];
    let rows = lane_rows(LANES, &waves, Some(0), NOW);
    let s = row(&rows, "hogwarts", "schools");
    // 14 Dec 07:00 is the newest: 6 days and 17 hours before now
    assert_eq!((s.idle_days, s.progress.as_deref(), s.stalled), (Some(6), Some("drawn"), false));
}

#[test]
fn stalled_starts_at_exactly_seven_days() {
    let stalled = |created: &str| row(&lane_rows(LANES, &[wave(Some(created), None)], None, NOW), "hogwarts", "schools").clone();
    let just_under = stalled("2026-12-14T00:00:01Z");
    assert_eq!((just_under.idle_days, just_under.stalled), (Some(6), false));
    let exactly = stalled("2026-12-14T00:00:00Z");
    assert_eq!((exactly.idle_days, exactly.stalled), (Some(7), true));
    let old = stalled("2026-10-01");
    assert!(old.stalled && old.idle_days.unwrap() > 60);
}

#[test]
fn a_time_in_the_future_is_progress_not_a_stall() {
    let rows = lane_rows(LANES, &[wave(Some("2027-01-01T00:00:00Z"), None)], None, NOW);
    assert_eq!(row(&rows, "hogwarts", "schools").idle_days, Some(0));
}

#[test]
fn a_parked_lane_is_never_stalled() {
    let doc = r#"{"lanes":[{"brand":"hogwarts","id":"schools","state":"parked","sender":"a@b.c","list":{"state":"ready"},"dailyCap":0}]}"#;
    let r = &lane_rows(doc, &[wave(Some("2026-01-01T00:00:00Z"), None)], None, NOW)[0];
    assert!(r.idle_days.unwrap() > 300 && !r.stalled);
    assert_eq!(r.next, "none");
}

#[test]
fn a_broken_document_or_lane_gives_nothing() {
    assert!(lane_rows("not json", &[], None, NOW).is_empty());
    assert!(lane_rows(r#"{"lanes":[{"id":"x"},{"brand":"b"}]}"#, &[], None, NOW).is_empty());
}

#[test]
fn dates_become_seconds() {
    assert_eq!(epoch_of("2026-12-21T00:00:00Z"), Some(NOW));
    assert_eq!(epoch_of("2026-12-21"), Some(NOW));
    assert_eq!(epoch_of("2026-12-21T01:02:03.500+02:00"), Some(NOW + 3723));
    for bad in ["", "soon", "2026/12/21", "2026-13-01", "1999-01-01", "2026-12-"] {
        assert_eq!(epoch_of(bad), None, "{bad}");
    }
}

/// The bundled copy is kun's file: when a kun checkout is there they must be the same document; without one this proves nothing and skips.
#[test]
fn the_bundled_copy_is_kuns_file_when_kun_is_here() {
    let kun = std::env::var_os("KUN_DIR").map(PathBuf::from).or_else(|| dirs::home_dir().map(|h| h.join("kun"))).map(|d| d.join("departments/sales/lanes.json"));
    let Some(text) = kun.and_then(|p| fs::read_to_string(p).ok()) else {
        eprintln!("no kun checkout: skipped");
        return;
    };
    let (ours, theirs): (Value, Value) = (serde_json::from_str(LANES).unwrap(), serde_json::from_str(&text).unwrap());
    assert_eq!(ours, theirs, "lanes.fixture.json differs from kun's lanes.json: copy it again");
}

#[test]
fn a_lane_carries_the_control_that_switches_it() {
    let rows = lane_rows(LANES, &[], None, NOW);
    let control = |brand, id| row(&rows, brand, id).control.clone();
    assert_eq!(control("hogwarts", "schools"), Some(LaneControl { kind: "loop".into(), brand: Some("hogwarts".into()), network: Some("email".into()), key: None }));
    assert!(rows.iter().any(|r| r.control.as_ref().is_some_and(|c| c.kind == "job" && c.key.is_some())), "some lane runs as a team job");
    assert!(rows.iter().any(|r| r.control.is_none()), "a lane nothing runs has none");
    let doc = r#"{"lanes":[
      {"brand":"a","id":"x","state":"active","control":{"kind":"job","key":"sales-funding"}},
      {"brand":"a","id":"y","state":"active","control":{"kind":"job"}},
      {"brand":"a","id":"z","state":"active","control":{"kind":"loop","brand":"a"}},
      {"brand":"a","id":"w","state":"active","control":{"kind":"rm -rf","key":"k"}}]}"#;
    let rows = lane_rows(doc, &[], None, NOW);
    assert_eq!(rows[0].control.as_ref().and_then(|c| c.key.as_deref()), Some("sales-funding"));
    assert!(rows[1..].iter().all(|r| r.control.is_none()), "an incomplete or unknown control is none");
}
