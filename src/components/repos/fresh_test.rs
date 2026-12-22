use std::{fs, path::Path, process::Command};

use super::{CodeState, code_state, fast_forward_main, fetch_main};

fn git(dir: &Path, args: &[&str]) {
    let ok = Command::new("git").args(["-c", "user.email=t@t", "-c", "user.name=t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"]).args(args).current_dir(dir).output().unwrap().status.success();
    assert!(ok, "git {args:?}");
}

fn commit(dir: &Path, file: &str, text: &str) {
    fs::create_dir_all(dir.join(file).parent().unwrap()).unwrap();
    fs::write(dir.join(file), text).unwrap();
    git(dir, &["add", "."]);
    git(dir, &["commit", "-qm", "c"]);
}

#[tokio::test]
async fn only_the_named_paths_count_and_a_fast_forward_brings_them_level() {
    let tmp = tempfile::tempdir().unwrap();
    let (up, here) = (tmp.path().join("up"), tmp.path().join("here"));
    fs::create_dir_all(&up).unwrap();
    git(&up, &["init", "-qb", "main"]);
    commit(&up, "code/a", "1");
    git(tmp.path(), &["clone", "-q", up.to_str().unwrap(), "here"]);
    let state = || code_state(&here, &["code"]).unwrap();
    let level = CodeState { dirty: false, differs: false, behind: false };
    assert_eq!(state(), level);

    commit(&up, "other/b", "1");
    fetch_main(&here).await.unwrap();
    assert_eq!(state(), CodeState { behind: true, ..level }, "another folder moved");

    commit(&up, "code/a", "2");
    fetch_main(&here).await.unwrap();
    assert_eq!(state(), CodeState { differs: true, behind: true, ..level });
    fast_forward_main(&here).await.unwrap();
    assert_eq!(state(), level);

    fs::write(here.join("code/new"), "x").unwrap();
    assert!(state().dirty, "a new file is a local change");
    fs::remove_file(here.join("code/new")).unwrap();
    git(&here, &["checkout", "-qb", "side"]);
    assert!(fast_forward_main(&here).await.is_err(), "never on another branch");
    assert_eq!(code_state(tmp.path(), &["code"]), None, "not a checkout");
}
