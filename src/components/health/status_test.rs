use super::{ERROR_CAP, derive};
use crate::health::last_error::{LastError, Stage};

fn err(message: &str) -> LastError {
    LastError { version: "1.0.1".into(), stage: Stage::Install, message: message.into(), at: 1 }
}

#[test]
fn no_check_yet_is_unknown() {
    assert_eq!(derive(None, false, None), ("unknown", None));
}

#[test]
fn the_last_check_decides_between_current_and_available() {
    assert_eq!(derive(Some(false), false, None).0, "up-to-date");
    assert_eq!(derive(Some(true), false, None).0, "available");
}

#[test]
fn a_staged_update_wins_and_a_failure_beats_a_check() {
    assert_eq!(derive(Some(true), true, Some(&err("x"))).0, "staged");
    let exit = LastError { stage: Stage::ExitInstall, ..err("the installer did not complete") };
    assert_eq!(derive(Some(true), true, Some(&exit)).0, "failed", "downloaded again is not installed");
    assert_eq!(derive(Some(true), false, Some(&err("disk full"))), ("failed", Some("disk full".to_owned())));
}

#[test]
fn the_heartbeat_carries_at_most_200_characters_of_the_error() {
    let long = "é".repeat(500);
    let (_, msg) = derive(None, false, Some(&err(&long)));
    assert_eq!(msg.unwrap().chars().count(), ERROR_CAP);
}
