use super::*;

#[test]
fn a_pass_is_due_once_a_day() {
    assert!(due(None, 1_000));
    assert!(!due(Some(1_000), 1_000 + EVERY_SECS - 1));
    assert!(due(Some(1_000), 1_000 + EVERY_SECS));
}

#[test]
fn the_stamp_file_is_the_last_run() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(last_run(dir.path()), None);
    stamp(dir.path(), 1_797_000_000);
    assert_eq!(last_run(dir.path()), Some(1_797_000_000));
}

#[test]
fn pmset_names_the_power_source() {
    assert!(parse_on_ac("Now drawing from 'AC Power'\n -InternalBattery-0 (id=1) 100%; charged"));
    assert!(!parse_on_ac("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1) 71%; discharging"));
}

#[test]
fn ioreg_idle_time_is_nanoseconds() {
    assert_eq!(parse_idle_secs("    | |   \"HIDIdleTime\" = 1500000000000\n"), Some(1500));
    assert_eq!(parse_idle_secs("nothing here"), None);
}

#[tokio::test]
async fn a_tick_before_a_day_has_passed_does_nothing() {
    let dir = tempfile::tempdir().unwrap();
    stamp(dir.path(), now());
    assert!(!tick(dir.path().to_path_buf()).await);
}
