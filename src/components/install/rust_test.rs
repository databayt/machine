use std::path::Path;

use super::*;

#[test]
fn every_contract_line_parses() {
    let cases = [
        ("PROGRESS:2:Installing Homebrew", InstallEvent::Progress { phase: 2, label: "Installing Homebrew".into() }),
        ("PROGRESS:3:A: label with a colon", InstallEvent::Progress { phase: 3, label: "A: label with a colon".into() }),
        ("STEP_OK:claude.cli", InstallEvent::StepOk { id: "claude.cli".into() }),
        ("STEP_FAIL:brew:no network: timed out", InstallEvent::StepFail { id: "brew".into(), message: "no network: timed out".into() }),
        ("STEP_FAIL:gh", InstallEvent::StepFail { id: "gh".into(), message: String::new() }),
        ("GH_CODE:AB12-CD34", InstallEvent::GhCode { code: "AB12-CD34".into() }),
        ("GH_DONE:abdout", InstallEvent::GhDone { login: "abdout".into() }),
        ("ORG:active", InstallEvent::Org { status: OrgStatus::Active }),
        ("ORG:pending", InstallEvent::Org { status: OrgStatus::Pending }),
        ("ORG:none", InstallEvent::Org { status: OrgStatus::Absent }),
        ("TOUCH:Allow notifications", InstallEvent::Touch { label: "Allow notifications".into() }),
        ("DONE", InstallEvent::Done),
        ("FAILED:no disk space", InstallEvent::Failed { message: "no disk space".into() }),
        ("  DONE\r", InstallEvent::Done),
    ];
    for (line, want) in cases {
        assert_eq!(parse_line(line), Some(want), "{line:?}");
    }
}

#[test]
fn anything_else_is_log() {
    for line in [
        "",
        "==> Downloading Homebrew",
        "PROGRESS:x:bad number",
        "PROGRESS:2",
        "STEP_OK:",
        "STEP_OK:has space",
        "STEP_OK:../escape",
        "GH_CODE:abcd-1234",
        "GH_CODE:ABCD1234",
        "GH_CODE:ABCD-12345",
        "GH_DONE:",
        "GH_DONE:bad login",
        "ORG:maybe",
        "DONE:extra",
        "done",
        "echo DONE",
    ] {
        assert_eq!(parse_line(line), None, "{line:?}");
    }
}

#[test]
fn device_codes_are_two_groups_of_four() {
    assert!(valid_code("AB12-CD34") && valid_code("0000-ZZZZ"));
    for bad in ["", "AB12", "AB12-CD3", "AB12-CD34-EF56", "ab12-cd34", "AB12_CD34", "AB1 -CD34", "\"A12-CD34"] {
        assert!(!valid_code(bad), "{bad:?}");
    }
}

#[test]
fn the_snapshot_follows_the_events() {
    let mut s = InstallSnapshot { running: true, ..InstallSnapshot::default() };
    for e in [
        InstallEvent::Stage { stage: Stage::Bootstrap },
        InstallEvent::Progress { phase: 1, label: "Tools".into() },
        InstallEvent::StepOk { id: "brew".into() },
        InstallEvent::StepFail { id: "gh".into(), message: "boom".into() },
        InstallEvent::Touch { label: "a".into() },
        InstallEvent::Touch { label: "b".into() },
        InstallEvent::GhCode { code: "AB12-CD34".into() },
        InstallEvent::Task { state: TaskKind::YourTurn, detail: "Type your password".into() },
    ] {
        s.apply(&e);
    }
    assert_eq!((s.phase, s.label.as_str(), s.touches), (1, "Tools", 2));
    assert_eq!(s.code.as_deref(), Some("AB12-CD34"));
    assert_eq!(s.task.as_ref().map(|t| t.detail.as_str()), Some("Type your password"));
    // A retried step replaces its row instead of adding one.
    s.apply(&InstallEvent::StepOk { id: "gh".into() });
    assert_eq!(s.items.len(), 2);
    assert!(s.items.iter().all(|i| i.ok));
    // gh signed in: the code and the page's line are gone.
    s.apply(&InstallEvent::GhDone { login: "abdout".into() });
    assert!(s.code.is_none() && s.task.is_none());
    s.apply(&InstallEvent::Done);
    assert_eq!((s.stage, s.running), (Stage::Done, false));
    s.apply(&InstallEvent::Failed { message: "late".into() });
    assert_eq!((s.stage, s.failure.as_deref()), (Stage::Failed, Some("late")));
}

#[test]
fn root_fetches_its_own_script_and_logs_to_the_app() {
    let log = Path::new("/Users/ali/.kun/machine/bootstrap/privileged.log");
    let sh = privileged_shell(Os::Mac, "ali", log).unwrap();
    assert!(sh.starts_with("mkdir -m 755 '/Users/ali/.kun/machine/bootstrap' || exit 97; t=$(mktemp -d /var/root/kun.XXXX 2>/dev/null || mktemp -d); curl -fsSL https://raw.githubusercontent.com/databayt/kun/main/.claude/scripts/bootstrap/privileged-mac.sh -o \"$t/p.sh\" && /bin/bash \"$t/p.sh\" ali > '/Users/ali/.kun/machine/bootstrap/privileged.log' 2>&1;"), "{sh}");
    assert!(sh.ends_with("rm -rf \"$t\"; exit $rc"), "{sh}");
    // Root never runs anything from the user-writable bootstrap folder.
    assert!(!sh.contains("bash '/Users"), "{sh}");
    assert!(privileged_shell(Os::Linux, "ali", log).unwrap().contains("privileged-linux.sh"));
    assert!(privileged_shell(Os::Windows, "ali", log).is_none());

    // A log path with spaces or quotes stays one shell word.
    let odd = privileged_shell(Os::Mac, "ali", Path::new("/Users/o'neil b/p.log")).unwrap();
    assert!(odd.contains("> '/Users/o'\\''neil b/p.log' 2>&1"), "{odd}");

    // Only a plain lowercase login is ever interpolated.
    for user in ["", "Ali", "-rf", "1ali", "a b", "a;b", "a'b", "$(id)", "a\"b", "a`b", "a\nb", &"a".repeat(33)] {
        assert!(!valid_user(user), "{user:?}");
        assert!(privileged_shell(Os::Mac, user, log).is_none(), "{user:?}");
    }
    for user in ["ali", "_svc", "o.neil-2", "a_b"] {
        assert!(valid_user(user), "{user:?}");
    }
    assert!(privileged_shell(Os::Mac, "ali", Path::new("/tmp/a\nb.log")).is_none());
}

#[test]
fn root_logs_into_a_folder_it_creates_fresh() {
    let log = privileged_log_path(Path::new("/private/tmp"), "ab12");
    assert_eq!(log, Path::new("/private/tmp/kun-priv-ab12/out.log"));
    let sh = privileged_shell(Os::Mac, "ali", &log).unwrap();
    // mkdir first, and the run stops if the folder (or a symlink planted there) already exists.
    assert!(sh.starts_with("mkdir -m 755 '/private/tmp/kun-priv-ab12' || exit 97;"), "{sh}");
    assert!(sh.contains("> '/private/tmp/kun-priv-ab12/out.log' 2>&1"), "{sh}");
}

#[test]
fn the_admin_dialog_command_is_one_applescript_literal() {
    let log = Path::new("/Users/ali/.kun/machine/bootstrap/privileged.log");
    let (program, args) = privileged_command(Os::Mac, "ali", log).unwrap();
    assert_eq!(program, "osascript");
    assert_eq!(args[0], "-e");
    let script = &args[1];
    let inner = script.strip_prefix("do shell script \"").and_then(|s| s.strip_suffix("\" with administrator privileges")).unwrap();
    // Every inner double quote is escaped, and undoing the escapes gives the shell command back.
    let mut prev_backslashes = 0;
    for c in inner.chars() {
        if c == '"' {
            assert_eq!(prev_backslashes % 2, 1, "unescaped quote in {inner}");
        }
        prev_backslashes = if c == '\\' { prev_backslashes + 1 } else { 0 };
    }
    let back = inner.replace("\\\"", "\"").replace("\\\\", "\\");
    assert_eq!(back, privileged_shell(Os::Mac, "ali", log).unwrap());
    // A backslash in a path survives the round trip too.
    let odd = privileged_command(Os::Mac, "ali", Path::new("/Users/a\\b/p.log")).unwrap().1.remove(1);
    assert!(odd.contains("a\\\\b"), "{odd}");
    assert!(osascript_args("echo \n").is_none());

    let (program, args) = privileged_command(Os::Linux, "ali", log).unwrap();
    assert_eq!((program.as_str(), args[0].as_str(), args[1].as_str()), ("pkexec", "/bin/sh", "-c"));
    assert_eq!(args[2], privileged_shell(Os::Linux, "ali", log).unwrap());
    assert!(privileged_command(Os::Windows, "ali", log).is_none());
}

#[test]
fn the_log_is_followed_line_by_line() {
    let mut t = LogTail::default();
    assert!(t.feed("PROGRESS:1:CLT").is_empty(), "an unfinished line waits");
    assert_eq!(t.feed("\nSTEP_OK:clt\r\nSTEP_"), ["PROGRESS:1:CLT", "STEP_OK:clt"]);
    assert_eq!(t.feed("OK:brew\n"), ["STEP_OK:brew"]);
    assert_eq!(t.feed("DONE").len(), 0);
    assert_eq!(t.finish().as_deref(), Some("DONE"));
    assert_eq!(t.finish(), None);
}

#[test]
fn each_os_runs_its_own_user_script() {
    let root = Path::new("/h/.kun/machine/bootstrap");
    assert_eq!(user_command(Os::Mac, root).unwrap(), ("/bin/bash".to_owned(), vec!["/h/.kun/machine/bootstrap/bootstrap/from-app-mac.sh".to_owned()]));
    assert!(user_command(Os::Linux, root).unwrap().1[0].ends_with("from-app-linux.sh"));
    let (ps, ps_args) = user_command(Os::Windows, root).unwrap();
    assert_eq!(ps, "powershell.exe");
    assert!(ps_args.contains(&"-File".to_owned()) && ps_args.last().unwrap().ends_with("from-app-windows.ps1"));
}

#[test]
fn the_fetch_plan_follows_the_contract() {
    let root = Path::new("/h/.kun/machine/bootstrap");
    let mac = fetch_plan(Os::Mac, root);
    let urls: Vec<&str> = mac.iter().map(|f| f.url.as_str()).collect();
    for want in [
        "https://raw.githubusercontent.com/databayt/kun/main/.claude/scripts/bootstrap/from-app-mac.sh",
        "https://raw.githubusercontent.com/databayt/kun/main/.claude/scripts/onboarding-mac.sh",
        "https://raw.githubusercontent.com/databayt/kun/main/.claude/scripts/lib/zero-touch.sh",
        "https://raw.githubusercontent.com/databayt/kun/main/.claude/scripts/lib/agents.sh",
        "https://raw.githubusercontent.com/databayt/kun/main/scripts/web/tasks/index.json",
        "https://raw.githubusercontent.com/databayt/kun/main/scripts/web/tasks/github-device.js",
        "https://raw.githubusercontent.com/databayt/kun/main/scripts/web/tasks/claude-login.js",
    ] {
        assert!(urls.contains(&want), "{want}");
    }
    assert!(!urls.iter().any(|u| u.contains("privileged")), "root fetches its own copy");
    // Relative paths are kept; scripts are required, task adapters are not.
    let lib = mac.iter().find(|f| f.url.ends_with("lib/zero-touch.sh")).unwrap();
    assert_eq!(lib.dest, root.join("lib/zero-touch.sh"));
    assert!(lib.required);
    let task = mac.iter().find(|f| f.url.ends_with("github-device.js")).unwrap();
    assert_eq!(task.dest, root.join("web/tasks/github-device.js"));
    assert!(!task.required);
    assert!(fetch_plan(Os::Windows, root).iter().any(|f| f.url.ends_with("bootstrap/from-app-windows.ps1")));
    // Every destination stays under the root.
    for os in [Os::Mac, Os::Linux, Os::Windows] {
        for f in fetch_plan(os, root) {
            assert!(f.dest.starts_with(root) && !f.dest.components().any(|c| c.as_os_str() == ".."), "{:?}", f.dest);
            assert!(f.url.starts_with("https://"));
        }
    }
}

#[test]
fn a_cancelled_password_dialog_is_not_an_error_dump() {
    assert_eq!(privileged_failure("execution error: User canceled. (-128)"), "The password step was cancelled.");
    assert!(privileged_failure("boom").contains("boom"));
    assert_ne!(privileged_failure(""), "");
}

fn seen(kind: TaskKind, detail: &str) -> TaskState {
    TaskState { kind, detail: detail.into() }
}

#[test]
fn the_poll_steps_when_the_adapter_can_act_and_waits_for_the_person() {
    let mut p = Poll::default();
    assert_eq!(p.next(Some(&seen(TaskKind::Loading, ""))), Action::Wait);
    assert_eq!(p.next(Some(&seen(TaskKind::NeedsInput, ""))), Action::Step);
    // The adapter filled the code and is waiting for the password.
    assert_eq!(p.next(Some(&seen(TaskKind::YourTurn, "Sign in to GitHub"))), Action::Front("Sign in to GitHub".into()));
    // The person is typing: nothing to do, the window is not pulled forward again.
    for _ in 0..30 {
        assert_eq!(p.next(Some(&seen(TaskKind::YourTurn, "Sign in to GitHub"))), Action::Wait);
    }
    // A new request from the page (the CAPTCHA, then the email code) is announced again.
    assert_eq!(p.next(Some(&seen(TaskKind::YourTurn, "Enter the code from your email"))), Action::Front("Enter the code from your email".into()));
    assert_eq!(p.next(Some(&seen(TaskKind::NeedsInput, ""))), Action::Step);
    assert_eq!(p.next(Some(&seen(TaskKind::Done, ""))), Action::Close);
}

#[test]
fn the_poll_gives_up_on_a_page_that_never_loads_or_never_moves() {
    let mut p = Poll::default();
    let mut last = Action::Wait;
    for _ in 0..LOAD_TICKS {
        last = p.next(None);
    }
    assert!(matches!(last, Action::Fail(_)));

    let mut p = Poll::default();
    let mut actions = Vec::new();
    for _ in 0..STUCK_TICKS {
        actions.push(p.next(Some(&seen(TaskKind::NeedsInput, ""))));
    }
    let steps = actions.iter().filter(|a| **a == Action::Step).count();
    assert_eq!(u32::try_from(steps).unwrap(), STEP_TICKS, "it does not hammer the page");
    assert!(matches!(actions.last(), Some(Action::Fail(_))));

    let mut p = Poll::default();
    assert_eq!(p.next(Some(&seen(TaskKind::Error, "boom"))), Action::Fail("boom".into()));
    // A page that answers resets the unreachable count.
    let mut p = Poll::default();
    for _ in 0..LOAD_TICKS - 1 {
        p.next(None);
    }
    assert_eq!(p.next(Some(&seen(TaskKind::NeedsInput, ""))), Action::Step);
    assert_eq!(p.next(None), Action::Wait);
}

#[test]
fn a_page_answer_is_read_safely() {
    let v = serde_json::json!({ "state": "your-turn", "detail": "Solve the puzzle" });
    assert_eq!(task_state_from(&v), TaskState { kind: TaskKind::YourTurn, detail: "Solve the puzzle".into() });
    for (raw, want) in [("needs-input", TaskKind::NeedsInput), ("done", TaskKind::Done), ("error", TaskKind::Error), ("loading", TaskKind::Loading), ("weird", TaskKind::Loading)] {
        assert_eq!(task_state_from(&serde_json::json!({ "state": raw })).kind, want);
    }
    assert_eq!(task_state_from(&serde_json::Value::Null).kind, TaskKind::Loading);
}

#[test]
fn kun_copy_of_a_task_wins_once_kun_is_cloned() {
    let dir = tempfile::tempdir().unwrap();
    let (kun, root) = (dir.path().join("kun"), dir.path().join("boot"));
    std::fs::create_dir_all(root.join("web/tasks")).unwrap();
    std::fs::write(root.join("web/tasks/github-device.js"), "window.__kunTask = 'fetched'").unwrap();
    std::fs::write(root.join("web/tasks/index.json"), r#"[{"id":"github-device","url":"https://github.com/login/device"},{"id":"Bad","url":"https://x.test"},{"id":"plain","url":"http://x.test"}]"#).unwrap();

    let (adapter, page) = task_sources(&kun, &root, "github-device");
    assert_eq!(adapter.as_deref(), Some("window.__kunTask = 'fetched'"));
    assert_eq!(page.unwrap().url, "https://github.com/login/device");

    std::fs::create_dir_all(kun.join("scripts/web/tasks")).unwrap();
    std::fs::write(kun.join("scripts/web/tasks/github-device.js"), "window.__kunTask = 'kun'").unwrap();
    assert_eq!(task_sources(&kun, &root, "github-device").0.as_deref(), Some("window.__kunTask = 'kun'"));

    // Nothing fetched: the GitHub page still has its address; an unknown task has none.
    let empty = dir.path().join("none");
    let (adapter, page) = task_sources(&empty, &empty, "github-device");
    assert!(adapter.is_none());
    assert_eq!(page.unwrap().url, "https://github.com/login/device");
    assert!(task_sources(&empty, &empty, "claude-login").1.is_none());
}

#[test]
fn a_task_script_carries_its_input_as_json() {
    let js = web::task_step_script(&serde_json::json!({ "code": "AB12-CD34" }));
    assert!(js.contains("t.step({\"code\":\"AB12-CD34\"})"), "{js}");
    assert!(web::valid_task_id("github-device") && web::valid_task_id("claude-login"));
    for bad in ["", "-x", "Git", "a b", "../x", "a/b"] {
        assert!(!web::valid_task_id(bad), "{bad:?}");
    }
    assert_eq!(web::task_label("github-device"), "web-task-github-device");
}
