use std::{
    collections::VecDeque,
    fs,
    future::Future,
    path::Path,
    sync::Mutex,
    time::Duration,
};

use super::{config::RUNNER_SCRIPT, *};
use crate::settings::{self, ServerSettings, Settings};

/// Records every call and answers from a queue (an empty queue answers "exit 0, nothing printed").
struct Fake {
    calls: Mutex<Vec<Call>>,
    replies: Mutex<VecDeque<Result<RunOut, String>>>,
}

impl Fake {
    fn with(replies: Vec<Result<RunOut, String>>) -> Self {
        Self { calls: Mutex::new(Vec::new()), replies: Mutex::new(replies.into()) }
    }
    fn argvs(&self) -> Vec<Vec<String>> {
        self.calls.lock().unwrap().iter().map(|c| c.args.clone()).collect()
    }
    fn count(&self) -> usize {
        self.calls.lock().unwrap().len()
    }
}

impl Runner for Fake {
    fn run(&self, call: &Call) -> impl Future<Output = Result<RunOut, String>> + Send {
        self.calls.lock().unwrap().push(call.clone());
        let reply = self.replies.lock().unwrap().pop_front().unwrap_or_else(|| Ok(RunOut { code: Some(0), ..RunOut::default() }));
        async move { reply }
    }
}

// Both return the queue's own type so a test can list replies and errors side by side.
#[allow(clippy::unnecessary_wraps)]
fn ok(stdout: &str) -> Result<RunOut, String> {
    Ok(RunOut { code: Some(0), stdout: stdout.to_owned(), stderr: String::new() })
}

#[allow(clippy::unnecessary_wraps)]
fn failed(stderr: &str) -> Result<RunOut, String> {
    Ok(RunOut { code: Some(1), stdout: String::new(), stderr: stderr.to_owned() })
}

const MAC_STATUS: &str = r#"{"os":"mac","supported":true,"applied":true,"sleep_disabled":true,"display_minutes":{"mains":10,"battery":10},"battery":{"lowpowermode":1},"auto_install":false,"lock_message":false,"presence":true,"saved_before":false,"power":"Battery Power","percent":69,"wants":{"minutes":10,"message":false}}"#;

/// A kun folder holding the files the actions look for.
fn kun_with(files: &[(&str, &str)]) -> tempfile::TempDir {
    let kun = tempfile::tempdir().unwrap();
    for (rel, text) in files {
        let path = kun.path().join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }
    kun
}

/// The tests that need a real kun folder run as the host's own system: a temp folder on Windows has
/// backslashes in its path, which the macOS and Linux forms rightly refuse.
const HOST: &str = if cfg!(windows) { "windows" } else { "macos" };
const HOST_SCRIPT: &str = if cfg!(windows) { ".claude/scripts/server-mode.ps1" } else { ".claude/scripts/keepawake-admin.sh" };

/// The whole argv the app must hand the runner on this host: the fixed leading arguments, the script, then `tail`.
/// Written out here, not taken from `script_for`, so a change there has to be made twice.
fn host_argv(kun: &Path, tail: &[&str]) -> Vec<String> {
    let root = kun.to_str().unwrap();
    let mut argv: Vec<String> = if cfg!(windows) {
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"].into_iter().map(str::to_owned).chain([format!(r"{root}\.claude\scripts\server-mode.ps1")]).collect()
    } else {
        vec![format!("{root}/.claude/scripts/keepawake-admin.sh")]
    };
    argv.extend(tail.iter().map(|word| (*word).to_owned()));
    argv
}

/// The runner script's path as the app builds it: joined, so the separator is the host's.
fn runner_path(kun: &Path) -> String {
    kun.join(RUNNER_SCRIPT).to_str().unwrap().to_owned()
}

fn saved(dir: &Path) -> ServerSettings {
    settings::load_in(dir).unwrap().server
}

// ---------------------------------------------------------------- pure

#[test]
fn each_os_has_its_own_program_and_leading_arguments() {
    let k = Path::new("/home/a/kun");
    assert_eq!(script_for("macos", k), Some((Program::Bash, vec!["/home/a/kun/.claude/scripts/keepawake-admin.sh".to_owned()])));
    assert_eq!(script_for("linux", k), Some((Program::Bash, vec!["/home/a/kun/.claude/scripts/server-mode-linux.sh".to_owned()])));
    let (program, args) = script_for("windows", Path::new(r"C:\Users\a\kun\")).unwrap();
    assert_eq!(program, Program::PowerShell);
    assert_eq!(args, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", r"C:\Users\a\kun\.claude\scripts\server-mode.ps1"]);
    for other in ["freebsd", "", "android", "darwin"] {
        assert_eq!(script_for(other, k), None, "{other}");
    }
}

#[test]
fn a_kun_path_with_a_dangerous_character_is_refused() {
    assert!(kun_path_is_safe("macos", "/Users/ali/kun"));
    assert!(kun_path_is_safe("macos", "/Users/علي/my kun-2"));
    assert!(kun_path_is_safe("windows", r"C:\Users\ali\kun"));
    for bad in ["/Users/o'neil/kun", "/Users/a\"b/kun", "/Users/a$HOME/kun", "/Users/a`b/kun", r"/Users/a\b/kun", "/Users/a\nb", ""] {
        assert!(!kun_path_is_safe("macos", bad), "{bad:?}");
        assert!(!kun_path_is_safe("linux", bad), "{bad:?}");
    }
    // On Windows the backslash is the separator, but the other four are still refused.
    for bad in [r"C:\o'neil\kun", "C:\\a\"b", r"C:\a$b", "C:\\a`b"] {
        assert!(!kun_path_is_safe("windows", bad), "{bad:?}");
    }
}

#[test]
fn apply_carries_a_number_and_one_fixed_flag_and_nothing_else() {
    assert_eq!(apply_verb(15, false), ["apply", "--minutes", "15"]);
    assert_eq!(apply_verb(5, true), ["apply", "--minutes", "5", "--message"]);
}

#[test]
fn the_macos_answer_is_read_and_unknown_keys_are_ignored() {
    let s = parse_status("macos", MAC_STATUS);
    assert!(s.supported && s.applied && s.presence && !s.saved_before && !s.lock_message);
    assert_eq!((s.display_minutes.mains, s.display_minutes.battery), (Some(10), Some(10)));
    assert_eq!((s.power.as_str(), s.percent, s.os.as_str()), ("Battery Power", Some(69), "mac"));
    assert_eq!(s.wants, Wants { minutes: 10, message: false });
    assert!(s.can_message, "a script that does not say can set a note");
    assert_eq!(s.error, None);
    // Noise before the one JSON line is skipped; nulls are fine.
    let noisy = format!("warming up\n{}\n", MAC_STATUS.replace(r#""percent":69"#, r#""percent":null"#));
    assert_eq!(parse_status("macos", &noisy).percent, None);
}

#[test]
fn a_wrong_or_unreadable_answer_falls_to_the_safe_side() {
    for junk in ["", "not json", "[1]", "42", "{"] {
        let s = parse_status("macos", junk);
        assert!(!s.supported && !s.applied && s.error.is_some(), "{junk:?}");
    }
    // Applied without being supported is not applied; wrong types read as off; a stray wanted time reads as ten.
    let s = parse_status("linux", r#"{"supported":false,"applied":true}"#);
    assert!(!s.supported && !s.applied);
    let s = parse_status("linux", r#"{"supported":"yes","applied":"yes","presence":1,"wants":{"minutes":7,"message":"y"}}"#);
    assert!(!s.supported && !s.applied && !s.presence);
    assert_eq!(s.wants, Wants { minutes: 10, message: false });
    assert!(!parse_status("macos", r#"{"supported":true,"applied":true,"can_message":false}"#).can_message);
}

#[test]
fn the_runner_answer_needs_both_switches_or_it_is_unavailable() {
    let r = parse_runner(r#"{"os":"mac","supported":true,"installed":true,"loaded":false,"label":"com.databayt.dispatch-runner","interval":120}"#);
    assert!(r.available && r.supported && r.installed && !r.loaded);
    assert_eq!((r.label.as_deref(), r.interval), (Some("com.databayt.dispatch-runner"), Some(120)));
    for junk in ["", "wrote /x.plist\nnot loaded", r#"{"installed":true}"#, r#"{"installed":"yes","loaded":true}"#, "[]"] {
        assert_eq!(parse_runner(junk), RunnerStatus::unavailable(None), "{junk:?}");
    }
}

#[test]
fn an_older_install_script_is_recognised_by_its_source_and_never_run() {
    let old = "// Writes the launch file. Never loads it.\nconst r = install();\n";
    assert!(!runner_source_has_verbs(old));
    assert!(!runner_source_has_verbs("case \"status\": break;"));
    assert!(runner_source_has_verbs("case \"status\": break;\ncase \"uninstall\": break;"));
}

#[test]
fn a_failed_run_shows_the_last_line_and_never_more_than_200_characters() {
    let out = RunOut { code: Some(1), stdout: "fine\n".into(), stderr: "warn\nuser cancelled the password prompt\n\n".into() };
    assert_eq!(last_line(&out), "user cancelled the password prompt");
    let only_out = RunOut { code: Some(1), stdout: "the only line".into(), stderr: String::new() };
    assert_eq!(last_line(&only_out), "the only line");
    assert_eq!(last_line(&RunOut::default()), "it failed without a message");
    let long = RunOut { stderr: "x".repeat(500), ..RunOut::default() };
    assert_eq!(last_line(&long).chars().count(), 200);
}

#[test]
fn the_change_timeout_leaves_time_for_a_password() {
    assert!(CHANGE_TIMEOUT >= Duration::from_mins(5));
}

// ---------------------------------------------------------------- status

#[tokio::test]
async fn status_runs_the_script_with_status_json_and_reads_it() {
    let kun = kun_with(&[(HOST_SCRIPT, "")]);
    let fake = Fake::with(vec![ok(MAC_STATUS)]);
    let s = status_with(&fake, HOST, kun.path()).await;
    assert!(s.supported && s.applied);
    assert_eq!(fake.argvs(), [host_argv(kun.path(), &["status", "--json"])]);
    assert_eq!(fake.calls.lock().unwrap()[0].timeout, STATUS_TIMEOUT);
}

#[tokio::test]
async fn every_status_failure_is_unsupported_with_a_line() {
    let kun = kun_with(&[(HOST_SCRIPT, "")]);
    for reply in [failed("no sudo here"), Err("the script took more than 15 s".to_owned()), ok("garbage")] {
        let s = status_with(&Fake::with(vec![reply]), HOST, kun.path()).await;
        assert!(!s.supported && !s.applied && s.error.is_some());
    }
    // No script for this OS, or no script file in this kun: unsupported, and nothing was run.
    let fake = Fake::with(vec![]);
    assert!(!status_with(&fake, "freebsd", Path::new("/home/a/kun")).await.supported);
    let bare = kun_with(&[]);
    let without = status_with(&fake, HOST, bare.path()).await;
    assert!(!without.supported);
    assert_eq!(without.error, None, "a kun that has no script yet is not an error");
    assert_eq!(fake.count(), 0);
}

#[tokio::test]
async fn an_unsafe_kun_path_runs_nothing_and_says_why() {
    let base = tempfile::tempdir().unwrap();
    let kun = base.path().join("o'neil");
    fs::create_dir_all(kun.join(".claude/scripts")).unwrap();
    fs::write(kun.join(HOST_SCRIPT), "").unwrap();
    let fake = Fake::with(vec![]);
    let s = status_with(&fake, HOST, &kun).await;
    assert!(!s.supported && s.error.as_deref().is_some_and(|e| e.contains("quote")));
    let dir = tempfile::tempdir().unwrap();
    let r = apply_with(&fake, HOST, &kun, dir.path(), 15, false).await;
    assert!(matches!(r, Err(ServerError::UnsafePath)));
    assert!(matches!(rollback_with(&fake, HOST, &kun, dir.path()).await, Err(ServerError::UnsafePath)));
    assert_eq!(fake.count(), 0);
    assert!(!dir.path().join("settings.json").exists(), "nothing saved either");
}

// ---------------------------------------------------------------- apply and rollback

#[tokio::test]
async fn apply_saves_the_choice_first_then_runs_apply_with_the_minutes() {
    let kun = kun_with(&[(HOST_SCRIPT, "")]);
    let dir = tempfile::tempdir().unwrap();
    let fake = Fake::with(vec![ok(""), ok(MAC_STATUS)]);
    let status = apply_with(&fake, HOST, kun.path(), dir.path(), 15, false).await.unwrap();
    assert!(status.applied);
    assert_eq!(fake.argvs(), [host_argv(kun.path(), &["apply", "--minutes", "15"]), host_argv(kun.path(), &["status", "--json"])]);
    assert_eq!(fake.calls.lock().unwrap()[0].timeout, CHANGE_TIMEOUT);
    let on = saved(dir.path());
    assert_eq!((on.enabled, on.minutes, on.message), (true, 15, false));
    // The file the script reads says 15 and no note.
    let json: serde_json::Value = serde_json::from_str(&fs::read_to_string(dir.path().join("settings.json")).unwrap()).unwrap();
    assert_eq!((json["server"]["minutes"].clone(), json["server"]["message"].clone()), (15.into(), false.into()));
}

#[tokio::test]
async fn apply_adds_the_message_flag_only_when_asked_and_leaves_the_runner_choice_alone() {
    let kun = kun_with(&[(HOST_SCRIPT, "")]);
    let dir = tempfile::tempdir().unwrap();
    settings::save_in(dir.path(), Settings { server: ServerSettings { take_tasks: true, ..ServerSettings::default() }, ..Settings::default() }).unwrap();
    let fake = Fake::with(vec![]);
    apply_with(&fake, HOST, kun.path(), dir.path(), 30, true).await.unwrap();
    assert_eq!(fake.argvs()[0], host_argv(kun.path(), &["apply", "--minutes", "30", "--message"]));
    let after = saved(dir.path());
    assert!(after.message && after.take_tasks, "takeTasks is its own choice");
}

#[tokio::test]
async fn a_cancelled_apply_puts_the_saved_choice_back() {
    let kun = kun_with(&[(HOST_SCRIPT, "")]);
    let dir = tempfile::tempdir().unwrap();
    // Off before: stays off and keeps its old time.
    let fake = Fake::with(vec![failed("server mode: cancelled at the password prompt")]);
    let err = apply_with(&fake, HOST, kun.path(), dir.path(), 30, true).await.unwrap_err();
    assert_eq!(err.to_string(), "server mode: cancelled at the password prompt");
    assert_eq!(saved(dir.path()), ServerSettings::default());
    assert_eq!(fake.count(), 1, "no status read after a failure");
    // On before with 5 minutes: changing the time failed, so it is still on with 5.
    settings::save_in(dir.path(), Settings { server: ServerSettings { enabled: true, minutes: 5, ..ServerSettings::default() }, ..Settings::default() }).unwrap();
    apply_with(&Fake::with(vec![Err("could not run the script: boom".into())]), HOST, kun.path(), dir.path(), 15, false).await.unwrap_err();
    let back = saved(dir.path());
    assert_eq!((back.enabled, back.minutes, back.message), (true, 5, false));
}

#[tokio::test]
async fn a_time_that_is_not_one_of_the_four_is_refused_before_anything_happens() {
    let kun = kun_with(&[(HOST_SCRIPT, "")]);
    let dir = tempfile::tempdir().unwrap();
    let fake = Fake::with(vec![]);
    for bad in [0, 1, 7, 20, 60, 180, 181, u32::MAX] {
        assert!(matches!(apply_with(&fake, HOST, kun.path(), dir.path(), bad, false).await, Err(ServerError::BadMinutes)), "{bad}");
        assert!(matches!(choose_with(dir.path(), bad, false), Err(ServerError::BadMinutes)), "{bad}");
    }
    assert_eq!(fake.count(), 0);
    assert!(!dir.path().join("settings.json").exists());
}

#[tokio::test]
async fn apply_without_a_script_for_this_os_says_to_update_kun() {
    let kun = kun_with(&[]);
    let dir = tempfile::tempdir().unwrap();
    let fake = Fake::with(vec![]);
    // This system's script is not in this kun yet.
    assert!(matches!(apply_with(&fake, HOST, kun.path(), dir.path(), 10, false).await, Err(ServerError::NoScript)));
    // A system kun has no script for at all.
    assert!(matches!(apply_with(&fake, "freebsd", Path::new("/home/a/kun"), dir.path(), 10, false).await, Err(ServerError::NoScript)));
    assert_eq!(fake.count(), 0);
}

#[tokio::test]
async fn windows_runs_powershell_with_the_fixed_arguments() {
    // The argv is built as text, so it can be checked from any host: the file check is skipped by naming the call directly.
    let (program, mut args) = script_for("windows", Path::new(r"C:\kun")).unwrap();
    args.extend(apply_verb(10, false));
    assert_eq!(program, Program::PowerShell);
    assert_eq!(args, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", r"C:\kun\.claude\scripts\server-mode.ps1", "apply", "--minutes", "10"]);
}

#[tokio::test]
async fn rollback_runs_the_verb_and_turns_enabled_off_only_after_it_worked() {
    let kun = kun_with(&[(HOST_SCRIPT, "")]);
    let dir = tempfile::tempdir().unwrap();
    settings::save_in(dir.path(), Settings { server: ServerSettings { enabled: true, minutes: 15, ..ServerSettings::default() }, ..Settings::default() }).unwrap();
    let off = r#"{"os":"mac","supported":true,"applied":false,"presence":false,"saved_before":false}"#;
    let fake = Fake::with(vec![failed("rollback: cancelled")]);
    assert!(rollback_with(&fake, HOST, kun.path(), dir.path()).await.is_err());
    assert!(saved(dir.path()).enabled, "a failed rollback leaves it on");
    let fake = Fake::with(vec![ok(""), ok(off)]);
    let status = rollback_with(&fake, HOST, kun.path(), dir.path()).await.unwrap();
    assert!(!status.applied);
    assert_eq!(fake.argvs()[0], host_argv(kun.path(), &["rollback"]));
    let after = saved(dir.path());
    assert_eq!((after.enabled, after.minutes), (false, 15), "the chosen time is kept");
}

// ---------------------------------------------------------------- the task runner

const NEW_INSTALL: &str = "switch (verb) { case 'status': case 'install': case 'uninstall': }";
const OLD_INSTALL: &str = "const r = install(); console.log('wrote', r.file);";

#[tokio::test]
async fn an_older_kun_never_gets_the_runner_script_run_and_reads_as_unavailable() {
    let kun = kun_with(&[(RUNNER_SCRIPT, OLD_INSTALL)]);
    let dir = tempfile::tempdir().unwrap();
    let fake = Fake::with(vec![]);
    let s = runner_status_with(&fake, kun.path()).await;
    assert_eq!(s, RunnerStatus::unavailable(None));
    assert!(matches!(runner_set_with(&fake, kun.path(), dir.path(), true).await, Err(ServerError::NoRunnerVerbs)));
    assert_eq!(fake.count(), 0, "an old install.mjs would write the launch file for any verb");
    // A kun without the file at all is the same.
    let none = kun_with(&[]);
    assert!(!runner_status_with(&fake, none.path()).await.available);
    assert_eq!(fake.count(), 0);
}

#[tokio::test]
async fn the_runner_is_read_and_switched_with_its_own_verbs() {
    let kun = kun_with(&[(RUNNER_SCRIPT, NEW_INSTALL)]);
    let dir = tempfile::tempdir().unwrap();
    let script = runner_path(kun.path());
    let on = r#"{"os":"mac","supported":true,"installed":true,"loaded":true,"label":"x","interval":120}"#;
    let off = r#"{"os":"mac","supported":true,"installed":false,"loaded":false,"label":"x","interval":120}"#;

    let fake = Fake::with(vec![ok(on)]);
    assert!(runner_status_with(&fake, kun.path()).await.loaded);
    assert_eq!(fake.argvs(), [[script.as_str(), "status", "--json"]]);
    assert_eq!(fake.calls.lock().unwrap()[0].program, Program::Node);

    let fake = Fake::with(vec![ok(""), ok(on)]);
    let r = runner_set_with(&fake, kun.path(), dir.path(), true).await.unwrap();
    assert!(r.loaded);
    assert_eq!(fake.argvs()[0], [script.as_str(), "install", "--load"]);
    assert!(saved(dir.path()).take_tasks);
    assert!(!saved(dir.path()).enabled, "taking tasks never switches server mode on");

    let fake = Fake::with(vec![ok(""), ok(off)]);
    let r = runner_set_with(&fake, kun.path(), dir.path(), false).await.unwrap();
    assert!(!r.loaded);
    assert_eq!(fake.argvs()[0], [script.as_str(), "uninstall"]);
    assert!(!saved(dir.path()).take_tasks);
}

#[tokio::test]
async fn a_failed_runner_switch_keeps_the_saved_choice_and_a_failed_read_is_off() {
    let kun = kun_with(&[(RUNNER_SCRIPT, NEW_INSTALL)]);
    let dir = tempfile::tempdir().unwrap();
    let err = runner_set_with(&Fake::with(vec![failed("launchctl: bootstrap failed")]), kun.path(), dir.path(), true).await.unwrap_err();
    assert_eq!(err.to_string(), "launchctl: bootstrap failed");
    assert!(!saved(dir.path()).take_tasks);
    for reply in [failed("usage: install.mjs"), Err("the script took more than 15 s".to_owned()), ok("wrote /x.plist")] {
        let s = runner_status_with(&Fake::with(vec![reply]), kun.path()).await;
        assert!(!s.available && !s.loaded && !s.installed);
    }
}

// ---------------------------------------------------------------- the choice while off

#[test]
fn choosing_a_time_while_off_saves_it_without_turning_anything_on() {
    let dir = tempfile::tempdir().unwrap();
    let s = choose_with(dir.path(), 30, true).unwrap();
    assert_eq!((s.enabled, s.minutes, s.message, s.take_tasks), (false, 30, true, false));
    assert_eq!(saved(dir.path()), s);
}
