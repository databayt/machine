//! The updater is only as safe as its config: the endpoint, a real public key, and signed artifacts.

use std::time::{Duration, SystemTime};

use super::{EVERY, QuitInstall, at_quit, due};

fn conf() -> serde_json::Value {
    serde_json::from_str(include_str!("../../../machine/tauri.conf.json")).unwrap()
}

#[test]
fn the_updater_config_is_present_and_points_at_the_release_feed() {
    let c = conf();
    let u = &c["plugins"]["updater"];
    assert_eq!(
        u["endpoints"][0],
        "https://github.com/databayt/machine/releases/latest/download/latest.json"
    );
    let key = u["pubkey"].as_str().unwrap();
    assert!(key.len() > 60, "a minisign public key, not a placeholder");
    assert!(!key.to_ascii_uppercase().contains("PRIVATE"));
    assert_eq!(c["bundle"]["createUpdaterArtifacts"], true);
}

#[test]
fn the_release_workflow_signs_with_secrets_only() {
    let wf = include_str!("../../../.github/workflows/release.yml");
    assert!(wf.contains("TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}"));
    assert!(wf.contains("TAURI_SIGNING_PRIVATE_KEY_PASSWORD"));
    assert!(wf.contains("tags:") && wf.contains("v*") && wf.contains("macos-latest"));
}

#[test]
fn windows_installs_quietly_so_a_quit_shows_no_installer() {
    assert_eq!(
        conf()["plugins"]["updater"]["windows"]["installMode"],
        "quiet"
    );
}

#[test]
fn a_quit_installs_only_a_ready_update_and_only_a_restart_reopens() {
    assert_eq!(at_quit(false, false), QuitInstall::Skip);
    assert_eq!(at_quit(false, true), QuitInstall::Skip);
    assert_eq!(at_quit(true, false), QuitInstall::Silent);
    assert_eq!(at_quit(true, true), QuitInstall::Reopen);
}

#[test]
fn the_next_check_is_due_by_the_clock_on_the_wall() {
    let last = SystemTime::UNIX_EPOCH + Duration::from_hours(100);
    assert!(!due(last, last + EVERY / 2));
    assert!(due(last, last + EVERY));
    assert!(due(last, last - Duration::from_hours(2)), "a clock set back never stops the checks");
}

#[test]
fn an_update_held_off_for_two_days_is_said() {
    use super::staging::waited_long;
    let since = SystemTime::UNIX_EPOCH + Duration::from_hours(100);
    assert!(!waited_long(since, since + Duration::from_hours(47)));
    assert!(waited_long(since, since + Duration::from_hours(48)));
    assert!(!waited_long(since, since - Duration::from_hours(1)));
}

#[test]
fn restart_now_goes_through_the_exit_event_that_installs() {
    let src = include_str!("actions.rs");
    let body = src.split("fn update_restart").nth(1).unwrap();
    let body = &body[..body.find("\n}").unwrap()];
    assert!(body.contains("app.request_restart()"));
    assert!(body.contains("write_marker(None)"), "it opens where the person was");
}
