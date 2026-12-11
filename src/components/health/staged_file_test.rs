use super::{Outcome, Staged, outcome, take_at, write_at};

fn s(version: &str, attempted: bool) -> Staged {
    Staged { version: version.to_owned(), attempted }
}

#[test]
fn nothing_staged_means_nothing_to_do() {
    assert_eq!(outcome("0.3.9", None), Outcome::Nothing);
}

#[test]
fn a_launch_on_the_staged_version_means_it_landed() {
    assert_eq!(outcome("0.3.10", Some(&s("0.3.10", true))), Outcome::Landed);
    assert_eq!(outcome("0.4.0", Some(&s("0.3.10", false))), Outcome::Landed);
}

#[test]
fn an_installer_that_started_and_left_the_old_version_failed() {
    assert_eq!(
        outcome("0.3.9", Some(&s("0.3.10", true))),
        Outcome::InstallerDidNotFinish("0.3.10".to_owned())
    );
}

#[test]
fn a_crash_before_the_exit_stages_again_at_once() {
    assert_eq!(outcome("0.3.9", Some(&s("0.3.10", false))), Outcome::StageNow);
}

#[test]
fn the_file_round_trips_and_is_deleted_when_taken() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("staged.json");
    assert_eq!(take_at(&p), None);
    write_at(&p, "0.3.10", false);
    write_at(&p, "0.3.10", true);
    assert_eq!(take_at(&p), Some(s("0.3.10", true)));
    assert!(!p.exists());
}
