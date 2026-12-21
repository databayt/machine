//! The idle relaunch decision, the marker, and the busy registry.

use std::time::Duration;

use super::{
    Quiet, UNFOCUSED_FOR, UNTOUCHED_FOR, idle_relaunch, left_alone, parse_marker, quiet_for,
};
use crate::health::busy::{busy, is_busy};

const LONG: Duration = Duration::from_mins(11);
const SHORT: Duration = Duration::from_mins(2);

#[test]
fn an_unfocused_idle_app_with_a_staged_update_relaunches() {
    assert!(idle_relaunch(true, LONG, false, false, false));
    assert!(idle_relaunch(true, UNFOCUSED_FOR, false, false, false));
}

#[test]
fn nothing_staged_means_nothing_to_install() {
    assert!(!idle_relaunch(false, LONG, true, false, false));
}

#[test]
fn a_window_used_a_moment_ago_waits() {
    assert!(!idle_relaunch(true, SHORT, false, false, false));
    assert!(!idle_relaunch(true, Duration::from_secs(UNFOCUSED_FOR.as_secs() - 1), false, false, false));
}

#[test]
fn every_window_hidden_or_minimized_is_idle_at_once() {
    assert!(idle_relaunch(true, Duration::ZERO, true, false, false));
}

#[test]
fn a_window_left_in_front_counts_only_when_nobody_touched_the_computer() {
    let long = UNTOUCHED_FOR.as_secs_f64();
    assert!(left_alone(true, Some(long)));
    assert!(!left_alone(true, Some(long - 1.0)));
    assert!(!left_alone(true, None), "unknown is not away");
    assert!(!left_alone(false, Some(long)), "another app is in front: the ten minutes without focus decide");
}

#[test]
fn running_work_always_blocks() {
    assert!(!idle_relaunch(true, LONG, true, true, false));
}

#[test]
fn a_shutdown_in_progress_blocks() {
    assert!(!idle_relaunch(true, LONG, true, false, true));
}

#[test]
fn the_window_comes_back_hidden_when_none_was_open_else_minimized() {
    assert_eq!(quiet_for(false), Quiet::Hidden);
    assert_eq!(quiet_for(true), Quiet::Minimized);
}

#[test]
fn a_fresh_marker_is_read_and_a_stale_or_broken_one_is_ignored() {
    let text = r#"{"mode":"minimized","at":1000}"#;
    // A marker from the version before has no address.
    let old = parse_marker(text, 1060).unwrap();
    assert_eq!((old.mode, old.url), (Some(Quiet::Minimized), None));
    let front = parse_marker(r#"{"mode":null,"at":1000,"url":"/en/?s=1"}"#, 1010).unwrap();
    assert_eq!((front.mode, front.url.as_deref()), (None, Some("/en/?s=1")));
    assert!(parse_marker(text, 1000 + 3600).is_none());
    assert!(parse_marker("nonsense", 1000).is_none());
}

#[test]
fn the_busy_registry_holds_while_a_guard_lives() {
    let guard = busy();
    assert!(is_busy());
    drop(guard);
    // The cooldown keeps the gaps inside one piece of work from looking idle.
    assert!(is_busy());
}

#[test]
fn the_long_paths_hold_a_guard() {
    for (file, src) in [
        ("chat/running.rs", include_str!("../chat/running.rs")),
        ("agent/run.rs", include_str!("../agent/run.rs")),
        ("voice/actions_hear.rs", include_str!("../voice/actions_hear.rs")),
        ("install/process.rs", include_str!("../install/process.rs")),
        ("notes/runner.rs", include_str!("../notes/runner.rs")),
        ("driver/run.rs", include_str!("../driver/run.rs")),
        ("driver/quick.rs", include_str!("../driver/quick.rs")),
        ("brainstorm/ask.rs", include_str!("../brainstorm/ask.rs")),
        ("terminal/session.rs", include_str!("../terminal/session.rs")),
        ("pool/background.rs", include_str!("../pool/background.rs")),
        ("dive/session.rs", include_str!("../dive/session.rs")),
        ("setup/run.rs", include_str!("../setup/run.rs")),
        ("gabriel/run.rs", include_str!("../gabriel/run.rs")),
        ("engine/update.rs", include_str!("../engine/update.rs")),
        ("repos/git.rs", include_str!("../repos/git.rs")),
        ("support/send.rs", include_str!("../support/send.rs")),
    ] {
        assert!(src.contains("crate::health::busy()"), "{file} must hold a busy guard");
    }
    for (file, src) in [
        ("memory/sleep_run.rs", include_str!("../memory/sleep_run.rs")),
        ("reports/mod.rs", include_str!("../reports/mod.rs")),
        ("support/run.rs", include_str!("../support/run.rs")),
        ("production/produce.rs", include_str!("../production/produce.rs")),
        ("long/actions.rs", include_str!("../long/actions.rs")),
    ] {
        assert!(src.contains("crate::health::brief()"), "{file} must hold a guard while its step runs");
    }
}
