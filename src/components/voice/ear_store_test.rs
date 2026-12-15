#![allow(clippy::cast_precision_loss)]
use super::*;
use crate::voice::ear::learn::{Source, Voice};

fn learned() -> Store {
    let mut st = Store::empty("m1");
    for i in 0..9_u64 {
        let v = Voice::from_slice(&[1.0, 0.01 * i as f32, 0.0]).unwrap();
        st.learner.hear(v, if i < 2 { Source::Dictation } else { Source::Live }, 1 + i % 2, 3.0, true);
    }
    st
}

#[test]
fn what_was_saved_is_what_is_loaded() {
    let dir = tempfile::tempdir().unwrap();
    let st = learned();
    assert!(st.learner.owner.is_some());
    save(dir.path(), &st).unwrap();
    assert_eq!(load(dir.path(), "m1"), st);
    assert!(!dir.path().join("voice-id.json.tmp").exists());
}

#[test]
fn a_missing_file_is_nothing_learned() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(load(dir.path(), "m1"), Store::empty("m1"));
    assert_eq!(load(&dir.path().join("no/such/folder"), "m1"), Store::empty("m1"));
}

#[test]
fn a_damaged_file_is_nothing_learned_and_never_an_error() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(FILE);
    for bad in [&b""[..], b"not json", b"{\"v\":1}", b"\xff\xfe\x00", b"[1,2,3]", b"{\"v\":1,\"model\":\"m1\",\"told\":false,\"learner\":{\"owner\":null,\"candidates\":[{\"voice\":[0,0],\"source\":\"live\",\"conv\":1,\"secs\":3}]}}"] {
        std::fs::write(&path, bad).unwrap();
        assert_eq!(load(dir.path(), "m1"), Store::empty("m1"), "{}", String::from_utf8_lossy(bad));
    }
    std::fs::write(&path, vec![b' '; 5_000_000]).unwrap();
    assert_eq!(load(dir.path(), "m1"), Store::empty("m1"), "a file too big to be ours");
    // And the next save puts a good file there.
    save(dir.path(), &learned()).unwrap();
    assert!(load(dir.path(), "m1").learner.owner.is_some());
}

#[test]
fn voices_of_different_lengths_are_damage() {
    let dir = tempfile::tempdir().unwrap();
    let mut st = learned();
    st.learner.candidates.push(crate::voice::ear::learn::Candidate { voice: Voice::from_slice(&[1.0, 2.0]).unwrap(), source: Source::Live, conv: 1, secs: 3.0 });
    save(dir.path(), &st).unwrap();
    assert_eq!(load(dir.path(), "m1"), Store::empty("m1"));
}

#[test]
fn another_model_or_version_starts_again() {
    let dir = tempfile::tempdir().unwrap();
    save(dir.path(), &learned()).unwrap();
    assert_eq!(load(dir.path(), "m2"), Store::empty("m2"));
    let mut old = learned();
    old.v = 0;
    save(dir.path(), &old).unwrap();
    assert_eq!(load(dir.path(), "m1"), Store::empty("m1"));
}

#[cfg(unix)]
#[test]
fn the_file_is_private_when_made_and_after_a_rewrite_over_a_loose_leftover() {
    use std::os::unix::fs::PermissionsExt;
    let mode = |p: &std::path::Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
    let dir = tempfile::tempdir().unwrap();
    save(dir.path(), &learned()).unwrap();
    assert_eq!(mode(&dir.path().join(FILE)), 0o600);
    let tmp = dir.path().join("voice-id.json.tmp");
    std::fs::write(&tmp, "stale").unwrap();
    std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o644)).unwrap();
    save(dir.path(), &learned()).unwrap();
    assert_eq!(mode(&dir.path().join(FILE)), 0o600, "a stale temp file with loose rights did not carry over");
    save_on(dir.path(), false).unwrap();
    assert_eq!(mode(&dir.path().join(LEARN_FILE)), 0o600);
    append_line(dir.path(), "x.jsonl", "{}").unwrap();
    assert_eq!(mode(&dir.path().join("x.jsonl")), 0o600);
}

#[test]
fn forget_deletes_the_file_and_a_missing_one_is_fine() {
    let dir = tempfile::tempdir().unwrap();
    forget(dir.path()).unwrap();
    save(dir.path(), &learned()).unwrap();
    forget(dir.path()).unwrap();
    assert!(!dir.path().join(FILE).exists());
    assert_eq!(load(dir.path(), "m1"), Store::empty("m1"));
}

#[test]
fn the_switch_is_on_until_turned_off_and_a_damaged_file_leaves_it_on() {
    let dir = tempfile::tempdir().unwrap();
    assert!(load_on(dir.path()));
    save_on(dir.path(), false).unwrap();
    assert!(!load_on(dir.path()));
    save_on(dir.path(), true).unwrap();
    assert!(load_on(dir.path()));
    std::fs::write(dir.path().join(LEARN_FILE), "junk").unwrap();
    assert!(load_on(dir.path()));
}

#[test]
fn forget_leaves_the_switch_alone() {
    let dir = tempfile::tempdir().unwrap();
    save_on(dir.path(), false).unwrap();
    save(dir.path(), &learned()).unwrap();
    forget(dir.path()).unwrap();
    assert!(!load_on(dir.path()));
}
