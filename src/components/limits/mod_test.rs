#![allow(clippy::float_cmp)] // the values are parsed from literal JSON: exact on purpose

use std::fs;

use super::*;

const NOW: f64 = 1_800_000_000.0;

fn file(body: &str) -> (tempfile::TempDir, std::path::PathBuf) {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("limits.json");
    fs::write(&p, body).unwrap();
    (d, p)
}

#[test]
fn a_fresh_file_reads_both_windows() {
    let body = format!(
        r#"{{"updated_at":{},"five_hour":{{"used_percentage":42.5,"resets_at":{}}},"seven_day":{{"used_percentage":10,"resets_at":{}}}}}"#,
        NOW - 60.0,
        NOW + 3600.0,
        NOW + 86_400.0
    );
    let (_d, p) = file(&body);
    let got = read_in(&p, NOW).unwrap();
    assert_eq!(got.five_hour.as_ref().unwrap().used_percentage, 42.5);
    assert_eq!(got.seven_day.unwrap().resets_at, Some(NOW + 86_400.0));
}

#[test]
fn one_window_is_enough_and_resets_may_be_missing() {
    let body = format!(r#"{{"updated_at":{NOW},"five_hour":{{"used_percentage":3}}}}"#);
    let (_d, p) = file(&body);
    let got = read_in(&p, NOW).unwrap();
    assert_eq!(got.five_hour.unwrap().resets_at, None);
    assert!(got.seven_day.is_none());
}

#[test]
fn missing_damaged_empty_and_stale_files_say_nothing() {
    let d = tempfile::tempdir().unwrap();
    assert!(read_in(&d.path().join("none.json"), NOW).is_none());
    let (_a, p) = file("not json");
    assert!(read_in(&p, NOW).is_none());
    let (_b, p) = file(&format!(r#"{{"updated_at":{NOW}}}"#));
    assert!(read_in(&p, NOW).is_none());
    let stale = format!(r#"{{"updated_at":{},"five_hour":{{"used_percentage":50}}}}"#, NOW - STALE_SECS - 1.0);
    let (_c, p) = file(&stale);
    assert!(read_in(&p, NOW).is_none());
    let edge = format!(r#"{{"updated_at":{},"five_hour":{{"used_percentage":50}}}}"#, NOW - STALE_SECS);
    let (_e, p) = file(&edge);
    assert!(read_in(&p, NOW).is_some());
}
