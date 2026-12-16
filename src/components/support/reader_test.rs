use std::sync::atomic::{AtomicUsize, Ordering};

use super::*;
use std::{fs, path::PathBuf, time::Duration};

/// 2026-12-07T10:00:00Z.
const NOW: u64 = 1_796_637_600;
const ON: Gates = Gates { enabled: true, since: 0, available: true };

fn iso_ago(secs: u64) -> String {
    // Built by hand from NOW so the test does not trust `epoch_of` to make its own input.
    let at = NOW - secs;
    let (hour, minute, second) = ((at % 86_400) / 3600, (at % 3600) / 60, at % 60);
    // civil-from-days (Howard Hinnant).
    let shifted = i64::try_from(at / 86_400).unwrap() + 719_468;
    let era = shifted.div_euclid(146_097);
    let day_of_era = shifted - era * 146_097;
    let year_of_era = (day_of_era - day_of_era / 1460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_index = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_index + 2) / 5 + 1;
    let month = if month_index < 10 { month_index + 3 } else { month_index - 9 };
    let year = year_of_era + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

fn wa(ok: bool, reason: Option<&str>, at: &str) -> WhatsappHealth {
    WhatsappHealth { ok, reason: reason.map(str::to_owned), at: Some(at.to_owned()), last_message_at: None }
}

fn health(w: Option<WhatsappHealth>, i: Option<InboxHealth>) -> Health {
    Health { whatsapp: w, inbox: i }
}

#[test]
fn iso_times_become_epoch_seconds() {
    assert_eq!(epoch_of("1970-01-01T00:00:00Z"), Some(0));
    assert_eq!(epoch_of("2026-12-07T10:00:00Z"), Some(NOW));
    assert_eq!(epoch_of("2026-12-07T10:00:00.123Z"), Some(NOW), "milliseconds are dropped");
    assert_eq!(epoch_of("2026-12-07T12:00:00+02:00"), Some(NOW), "an offset is applied");
    assert_eq!(epoch_of("2026-12-07T05:30:00-04:30"), Some(NOW));
    assert_eq!(epoch_of("2026-12-07T10:00:00"), Some(NOW), "no zone reads as UTC");
    assert_eq!(epoch_of("2024-02-29T00:00:00Z"), Some(1_709_164_800), "a leap day");
    for bad in ["", "yesterday", "2026-13-01T00:00:00Z", "2026-12-07", "2026-12-07T25:00:00Z", "2026-12-07T10:00:00+2"] {
        assert_eq!(epoch_of(bad), None, "{bad}");
    }
}

#[test]
fn health_missing_or_broken_is_unknown() {
    for bad in ["", "not json", "[]", "null", "7", r#"{"whatsapp": 7, "inbox": "x"}"#, "{}"] {
        assert_eq!(parse_health(bad), Health::default(), "{bad}");
    }
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(read_health(dir.path()), Health::default(), "no file");
    // A part whose `ok` is not a boolean is unknown, the other part still reads.
    let h = parse_health(r#"{"whatsapp":{"ok":"yes"},"inbox":{"ok":true,"at":"2026-12-07T10:00:00Z"}}"#);
    assert_eq!(h.whatsapp, None);
    assert!(h.inbox.is_some_and(|i| i.ok && i.reason.is_none()));
}

#[test]
fn health_reads_every_whatsapp_reason() {
    for reason in ["no-access", "missing", "error"] {
        let h = parse_health(&format!(r#"{{"whatsapp":{{"ok":false,"reason":"{reason}","at":"2026-12-07T10:00:00Z","lastMessageAt":null}}}}"#));
        let w = h.whatsapp.unwrap();
        assert!(!w.ok);
        assert_eq!(w.reason.as_deref(), Some(reason));
        assert_eq!(w.at.as_deref(), Some("2026-12-07T10:00:00Z"));
        assert_eq!(w.last_message_at, None);
    }
    // An unknown or missing reason on a failure reads as `error`; a success has none.
    for body in [r#"{"ok":false,"reason":"gremlins"}"#, r#"{"ok":false}"#, r#"{"ok":false,"reason":7}"#] {
        let h = parse_health(&format!(r#"{{"whatsapp":{body}}}"#));
        assert_eq!(h.whatsapp.unwrap().reason.as_deref(), Some("error"), "{body}");
    }
    let ok = parse_health(r#"{"whatsapp":{"ok":true,"reason":"no-access","at":"2026-12-07T10:00:00Z","lastMessageAt":"2026-12-07T09:58:00Z"}}"#).whatsapp.unwrap();
    assert!(ok.ok && ok.reason.is_none());
    assert_eq!(ok.last_message_at.as_deref(), Some("2026-12-07T09:58:00Z"));
}

#[test]
fn health_reads_every_inbox_reason() {
    for reason in ["off", "http", "error"] {
        let h = parse_health(&format!(r#"{{"inbox":{{"ok":false,"reason":"{reason}","detail":"HTTP 502","at":"2026-12-07T10:00:00Z"}}}}"#));
        let i = h.inbox.unwrap();
        assert_eq!((i.ok, i.reason.as_deref(), i.detail.as_str()), (false, Some(reason), "HTTP 502"));
    }
    let odd = parse_health(r#"{"inbox":{"ok":false,"reason":"x","detail":7}}"#).inbox.unwrap();
    assert_eq!((odd.reason.as_deref(), odd.detail.as_str(), odd.at), (Some("error"), "", None));
}

#[test]
fn health_reads_from_the_state_folder() {
    let dir = tempfile::tempdir().unwrap();
    fs::create_dir_all(dir.path().join("state/support")).unwrap();
    fs::write(dir.path().join("state/support/health.json"), r#"{"whatsapp":{"ok":true,"at":"2026-12-07T10:00:00Z"}}"#).unwrap();
    assert!(read_health(dir.path()).whatsapp.is_some_and(|w| w.ok));
    let s = crate::support::read_state_with(dir.path(), &ON, NOW);
    assert_eq!(s.groups.status, ReadStatus::Ok);
    assert_eq!(s.groups.last_read_at.as_deref(), Some("2026-12-07T10:00:00Z"));
}

#[test]
fn status_off_when_the_setting_is_off() {
    let good = health(Some(wa(true, None, &iso_ago(10))), None);
    let off = Gates { enabled: false, since: 0, available: true };
    assert_eq!(status_of(&good, &off, NOW), ReadStatus::Off);
    assert_eq!(status_of(&Health::default(), &off, NOW), ReadStatus::Off);
    let failed = health(Some(wa(false, Some("no-access"), &iso_ago(10))), None);
    assert_eq!(status_of(&failed, &off, NOW), ReadStatus::Off, "a failure does not matter while reading is off");
}

#[test]
fn status_unknown_without_a_usable_file() {
    assert_eq!(status_of(&Health::default(), &ON, NOW), ReadStatus::Unknown);
    let no_time = health(Some(WhatsappHealth { ok: true, ..WhatsappHealth::default() }), None);
    assert_eq!(status_of(&no_time, &ON, NOW), ReadStatus::Unknown, "a success with no time cannot be judged");
    let bad_time = health(Some(wa(true, None, "yesterday")), None);
    assert_eq!(status_of(&bad_time, &ON, NOW), ReadStatus::Unknown);
}

#[test]
fn status_ok_stale_and_the_twenty_minute_edge() {
    let at = |secs| health(Some(wa(true, None, &iso_ago(secs))), None);
    assert_eq!(status_of(&at(30), &ON, NOW), ReadStatus::Ok);
    assert_eq!(status_of(&at(STALE_AFTER_SECS), &ON, NOW), ReadStatus::Ok, "exactly 20 minutes is still fine");
    assert_eq!(status_of(&at(STALE_AFTER_SECS + 1), &ON, NOW), ReadStatus::Stale);
    assert_eq!(status_of(&at(6 * 86_400), &ON, NOW), ReadStatus::Stale);
}

#[test]
fn status_is_judged_by_at_not_by_the_last_message() {
    // A tick that read nothing new: the last message is days old, the read itself is a minute old.
    let mut w = wa(true, None, &iso_ago(60));
    w.last_message_at = Some(iso_ago(5 * 86_400));
    assert_eq!(status_of(&health(Some(w), None), &ON, NOW), ReadStatus::Ok);
    // And the other way round: a fresh last message does not hide an old read.
    let mut w = wa(true, None, &iso_ago(3600));
    w.last_message_at = Some(iso_ago(60));
    assert_eq!(status_of(&health(Some(w), None), &ON, NOW), ReadStatus::Stale);
}

#[test]
fn status_failed_reads_are_no_access_or_error() {
    let f = |reason: Option<&str>| health(Some(wa(false, reason, &iso_ago(30))), None);
    assert_eq!(status_of(&f(Some("no-access")), &ON, NOW), ReadStatus::NoAccess);
    assert_eq!(status_of(&f(Some("missing")), &ON, NOW), ReadStatus::Error);
    assert_eq!(status_of(&f(Some("error")), &ON, NOW), ReadStatus::Error);
    assert_eq!(status_of(&f(None), &ON, NOW), ReadStatus::Error);
}

#[test]
fn status_inbox_off_is_not_an_error_but_a_failed_inbox_is() {
    let inbox = |ok, reason: Option<&str>| InboxHealth { ok, reason: reason.map(str::to_owned), detail: String::new(), at: None };
    let w = Some(wa(true, None, &iso_ago(30)));
    assert_eq!(status_of(&health(w.clone(), Some(inbox(false, Some("off")))), &ON, NOW), ReadStatus::Ok);
    assert_eq!(status_of(&health(w.clone(), Some(inbox(true, None))), &ON, NOW), ReadStatus::Ok);
    assert_eq!(status_of(&health(w.clone(), Some(inbox(false, Some("http")))), &ON, NOW), ReadStatus::Error);
    assert_eq!(status_of(&health(w, Some(inbox(false, Some("error")))), &ON, NOW), ReadStatus::Error);
    // No-access outranks a failing inbox.
    let f = health(Some(wa(false, Some("no-access"), &iso_ago(30))), Some(inbox(false, Some("http"))));
    assert_eq!(status_of(&f, &ON, NOW), ReadStatus::NoAccess);
}

#[test]
fn status_first_read_after_turning_it_on_is_not_stale() {
    let on_since = |ago| Gates { enabled: true, since: NOW - ago, available: true };
    let old = health(Some(wa(true, None, &iso_ago(6 * 86_400))), None);
    assert_eq!(status_of(&old, &on_since(30), NOW), ReadStatus::Unknown, "just turned on: waiting for the first read");
    assert_eq!(status_of(&old, &on_since(FIRST_READ_GRACE_SECS + 1), NOW), ReadStatus::Stale, "still nothing after ten minutes");
    // A read after the switch counts at once.
    let fresh = health(Some(wa(true, None, &iso_ago(10))), None);
    assert_eq!(status_of(&fresh, &on_since(30), NOW), ReadStatus::Ok);
    // A failure from before the switch is not news; one after it is.
    let before = health(Some(wa(false, Some("no-access"), &iso_ago(3600))), None);
    assert_eq!(status_of(&before, &on_since(30), NOW), ReadStatus::Unknown);
    let after = health(Some(wa(false, Some("no-access"), &iso_ago(5))), None);
    assert_eq!(status_of(&after, &on_since(30), NOW), ReadStatus::NoAccess);
}

#[test]
fn the_last_read_time_is_only_a_successful_read() {
    let ok = health(Some(wa(true, None, "2026-12-07T09:59:00Z")), None);
    assert_eq!(groups_of(&ok, &ON, NOW).last_read_at.as_deref(), Some("2026-12-07T09:59:00Z"));
    let failed = health(Some(wa(false, Some("error"), "2026-12-07T09:59:00Z")), None);
    assert_eq!(groups_of(&failed, &ON, NOW).last_read_at, None);
    assert_eq!(groups_of(&Health::default(), &ON, NOW).last_read_at, None);
    let g = groups_of(&ok, &Gates { enabled: false, since: 0, available: false }, NOW);
    assert_eq!((g.enabled, g.available, g.status), (false, false, ReadStatus::Off));
}

#[test]
fn status_serializes_as_words_the_screen_reads() {
    let words: Vec<String> = [ReadStatus::Ok, ReadStatus::NoAccess, ReadStatus::Stale, ReadStatus::Error, ReadStatus::Off, ReadStatus::Unknown]
        .iter()
        .map(|s| serde_json::to_value(s).unwrap().as_str().unwrap().to_owned())
        .collect();
    assert_eq!(words, ["ok", "no-access", "stale", "error", "off", "unknown"]);
}

#[test]
fn the_setting_is_off_by_default_and_a_damaged_file_is_off() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(load_prefs_in(dir.path()), Prefs::default());
    assert!(!Prefs::default().read_groups);
    fs::write(dir.path().join("support.json"), "{not json").unwrap();
    assert!(!load_prefs_in(dir.path()).read_groups, "damaged reads as off");
    fs::write(dir.path().join("support.json"), r#"{"readGroups":"yes"}"#).unwrap();
    assert!(!load_prefs_in(dir.path()).read_groups, "a wrong type reads as off");
    fs::write(dir.path().join("support.json"), "{}").unwrap();
    assert!(!load_prefs_in(dir.path()).read_groups, "an older file without the key reads as off");
}

#[test]
fn the_setting_is_saved_and_remembers_when_it_was_turned_on() {
    let dir = tempfile::tempdir().unwrap();
    let on = set_reading_in(dir.path(), true, 1000).unwrap();
    assert_eq!(on, Prefs { read_groups: true, read_groups_since: 1000 });
    assert_eq!(load_prefs_in(dir.path()), on);
    assert_eq!(set_reading_in(dir.path(), true, 5000).unwrap().read_groups_since, 1000, "turning it on twice keeps the first time");
    assert_eq!(set_reading_in(dir.path(), false, 6000).unwrap(), Prefs::default());
    assert!(!load_prefs_in(dir.path()).read_groups);
    assert_eq!(set_reading_in(dir.path(), true, 7000).unwrap().read_groups_since, 7000);
}

#[test]
fn reading_needs_macos_the_scripts_and_whatsapp() {
    let kun = tempfile::tempdir().unwrap();
    let home = tempfile::tempdir().unwrap();
    assert!(!available_in(true, kun.path(), home.path()), "nothing is there");
    let touch = |p: PathBuf| {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, "x").unwrap();
    };
    touch(kun.path().join("scripts/support/loop.mjs"));
    assert!(!available_in(true, kun.path(), home.path()), "scripts only");
    touch(home.path().join(".claude/bin/job-run.sh"));
    assert!(!available_in(true, kun.path(), home.path()), "no WhatsApp database");
    touch(whatsapp_db(home.path()));
    assert!(available_in(true, kun.path(), home.path()));
    assert!(!available_in(false, kun.path(), home.path()), "not macOS");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let folder = whatsapp_db(home.path()).parent().unwrap().to_path_buf();
        fs::set_permissions(&folder, fs::Permissions::from_mode(0o000)).unwrap();
        let refused = available_in(true, kun.path(), home.path());
        fs::set_permissions(&folder, fs::Permissions::from_mode(0o755)).unwrap();
        assert!(refused, "a database macOS will not show is still there");
    }
    fs::remove_file(kun.path().join("scripts/support/loop.mjs")).unwrap();
    assert!(!available_in(true, kun.path(), home.path()), "the kun support scripts are gone");
}

#[tokio::test]
async fn a_tick_that_may_not_run_does_not_run() {
    let gate = Gate::new();
    let calls = AtomicUsize::new(0);
    let run = || async {
        calls.fetch_add(1, Ordering::SeqCst);
        Ok(String::new())
    };
    assert_eq!(tick_with(&gate, false, run).await, Tick::Skipped);
    assert_eq!(calls.load(Ordering::SeqCst), 0);
    assert_eq!(tick_with(&gate, true, run).await, Tick::Ran);
    assert_eq!(calls.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn a_tick_while_another_ingest_runs_does_not_run_twice() {
    let gate = Gate::new();
    let held = gate.enter().expect("free at the start");
    let calls = AtomicUsize::new(0);
    let run = || async {
        calls.fetch_add(1, Ordering::SeqCst);
        Ok(String::new())
    };
    assert_eq!(tick_with(&gate, true, run).await, Tick::Busy, "Run now is in");
    assert_eq!(calls.load(Ordering::SeqCst), 0);
    drop(held);
    assert_eq!(tick_with(&gate, true, run).await, Tick::Ran, "free again once it ends");
    assert_eq!(calls.load(Ordering::SeqCst), 1);
}

#[tokio::test(start_paused = true)]
async fn two_overlapping_ticks_run_once() {
    let gate = Gate::new();
    let calls = AtomicUsize::new(0);
    let run = || async {
        calls.fetch_add(1, Ordering::SeqCst);
        tokio::time::sleep(Duration::from_secs(30)).await;
        Ok(String::new())
    };
    let (a, b) = tokio::join!(tick_with(&gate, true, run), tick_with(&gate, true, run));
    assert_eq!(calls.load(Ordering::SeqCst), 1);
    let mut got = [a, b];
    got.sort_by_key(|t| matches!(t, Tick::Busy));
    assert_eq!(got, [Tick::Ran, Tick::Busy]);
}

#[tokio::test]
async fn a_failed_tick_is_a_result_and_frees_the_gate() {
    let gate = Gate::new();
    let t = tick_with(&gate, true, || async { Err(SupportError::Run("authorization denied".to_owned())) }).await;
    assert_eq!(t, Tick::Failed("authorization denied".to_owned()));
    assert!(gate.enter().is_some(), "the next tick can run");
}

#[test]
fn the_fixed_settings_address_is_the_full_disk_access_pane() {
    assert_eq!(FULL_DISK_ACCESS, "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles");
    assert_eq!((FIRST_TICK, EVERY), (Duration::from_mins(1), Duration::from_mins(5)));
}

#[test]
fn sending_needs_macos_the_loop_and_whatsapp_but_not_the_setting_or_job_run() {
    let kun = tempfile::tempdir().unwrap();
    let home = tempfile::tempdir().unwrap();
    assert!(!outgoing_available_in(true, kun.path(), home.path()), "nothing installed");
    fs::create_dir_all(kun.path().join("scripts/support")).unwrap();
    fs::write(kun.path().join("scripts/support/loop.mjs"), "").unwrap();
    assert!(!outgoing_available_in(true, kun.path(), home.path()), "no WhatsApp database yet");
    let db = whatsapp_db(home.path());
    fs::create_dir_all(db.parent().unwrap()).unwrap();
    fs::write(&db, "").unwrap();
    assert!(outgoing_available_in(true, kun.path(), home.path()), "no job-run.sh and no setting are needed");
    assert!(!outgoing_available_in(false, kun.path(), home.path()), "not macOS");
}

#[test]
fn the_send_timer_runs_only_when_a_reply_is_approved() {
    let approved = r#"{"c1":{"note":"x"},"c2":{"approved":{"hash":"h","at":"2026-12-07T10:00:00Z"}}}"#;
    assert!(outgoing_due(true, Some(approved)));
    assert!(!outgoing_due(false, Some(approved)), "cannot send here");
    assert!(!outgoing_due(true, None), "no meta file");
    assert!(!outgoing_due(true, Some("not json")));
    assert!(!outgoing_due(true, Some(r#"{"c1":{"sendUnknown":{"reason":"in-flight"}},"c2":{"approved":null}}"#)), "unknown is not approved");
    assert!(!outgoing_due(true, Some("{}")));
}

#[tokio::test]
async fn the_send_timer_shares_the_ingest_latch() {
    let gate = Gate::new();
    let _ingest = gate.enter().expect("an ingest holds the latch");
    let ran = AtomicUsize::new(0);
    let run = || async {
        ran.fetch_add(1, Ordering::SeqCst);
        Ok::<_, SupportError>(String::new())
    };
    assert_eq!(tick_with(&gate, true, run).await, Tick::Busy, "that minute is skipped");
    assert_eq!(ran.load(Ordering::SeqCst), 0);
}

/// What the page's `deskNotice` answered for each status and switch (`notice.fixture.json`, recorded before it moved here).
#[test]
fn notices_match_the_page() {
    let rows: Vec<serde_json::Value> = serde_json::from_str(include_str!("notice.fixture.json")).expect("fixture is JSON");
    assert_eq!(rows.len(), 11);
    for r in &rows {
        let status = match r["status"].as_str().expect("status") {
            "ok" => ReadStatus::Ok,
            "no-access" => ReadStatus::NoAccess,
            "stale" => ReadStatus::Stale,
            "error" => ReadStatus::Error,
            "off" => ReadStatus::Off,
            _ => ReadStatus::Unknown,
        };
        let (enabled, available) = (r["enabled"].as_bool().expect("enabled"), r["available"].as_bool().expect("available"));
        let got = Notice::of(status, enabled, available).map(|n| serde_json::to_value(n).expect("notice"));
        assert_eq!(got.unwrap_or(serde_json::Value::Null), r["notice"], "{r}");
    }
}
