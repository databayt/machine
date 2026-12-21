use super::{Stage, clear_at, has_reached, read_at, record_at};

#[test]
fn a_recorded_failure_reads_back_and_clears() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("nested").join("update-error.json");
    assert!(read_at(&p).is_none());
    record_at(&p, "1.2.0", Stage::Install, "disk full", 42);
    let e = read_at(&p).unwrap();
    assert_eq!((e.version.as_str(), e.stage, e.message.as_str(), e.at), ("1.2.0", Stage::Install, "disk full", 42));
    // The newest failure wins.
    record_at(&p, "1.2.1", Stage::Download, "offline", 43);
    assert_eq!(read_at(&p).unwrap().version, "1.2.1");
    clear_at(&p);
    assert!(read_at(&p).is_none());
}

#[test]
fn the_stage_is_written_in_kebab_case() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("e.json");
    record_at(&p, "1.0.0", Stage::ExitInstall, "x", 1);
    assert!(std::fs::read_to_string(&p).unwrap().contains("\"exit-install\""));
}

#[test]
fn a_damaged_file_counts_as_no_failure() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("e.json");
    std::fs::write(&p, "{ not json").unwrap();
    assert!(read_at(&p).is_none());
}

#[test]
fn the_update_has_landed_once_the_running_version_reaches_it() {
    assert!(has_reached("0.3.10", "0.3.10"));
    assert!(has_reached("0.3.11", "0.3.10"));
    assert!(has_reached("0.10.0", "0.9.9"));
    assert!(!has_reached("0.3.9", "0.3.10"));
    assert!(!has_reached("0.3.10", "v0.4.0"));
    assert!(has_reached("1.0.0", "1.0.0-beta.2"));
}

#[test]
fn an_installer_that_did_not_finish_stands_until_its_version_lands() {
    let e = |stage| super::LastError { version: "0.4.0".into(), stage, message: "x".into(), at: 1 };
    assert!(super::still_stands(&e(super::Stage::ExitInstall), "0.4.0"));
    assert!(!super::still_stands(&e(super::Stage::ExitInstall), "0.4.1"), "a newer version starts clean");
    assert!(!super::still_stands(&e(super::Stage::Download), "0.4.0"));
}
