use std::path::Path;

use super::{
    config::{LOAD_TICKS, STEP_TICKS, STUCK_TICKS},
    process::run_lines,
    tasks::task_sources,
    *,
};
use crate::{driver::DriverKind, setup::RepairOutcome, brainstorm};

#[test]
fn every_contract_line_parses() {
    let cases = [
        ("PROGRESS:foundation:Installing Homebrew", InstallEvent::Progress { phase: "foundation".into(), label: "Installing Homebrew".into() }),
        ("PROGRESS:github:A: label with a colon", InstallEvent::Progress { phase: "github".into(), label: "A: label with a colon".into() }),
        ("PROGRESS:brain:opencode", InstallEvent::Progress { phase: "brain".into(), label: "opencode".into() }),
        // A numeric phase from an old script is the foundation.
        ("PROGRESS:2:Installing Homebrew", InstallEvent::Progress { phase: "foundation".into(), label: "Installing Homebrew".into() }),
        ("BRAIN_READY:opencode", InstallEvent::BrainReady { driver: "opencode".into() }),
        ("BRAIN_READY:codex", InstallEvent::BrainReady { driver: "codex".into() }),
        ("AUTH:codex-device:https://auth.openai.com/codex/device:ABCD-12345", InstallEvent::Auth { task: "codex-device".into(), url: "https://auth.openai.com/codex/device".into(), code: Some("ABCD-12345".into()) }),
        ("AUTH:claude-login:https://claude.ai/oauth/authorize?code=true&client_id=x:", InstallEvent::Auth { task: "claude-login".into(), url: "https://claude.ai/oauth/authorize?code=true&client_id=x".into(), code: None }),
        ("AUTH:claude-login:https://claude.ai/login", InstallEvent::Auth { task: "claude-login".into(), url: "https://claude.ai/login".into(), code: None }),
        ("AUTH:agy-login:https://accounts.example.com:8443/x:", InstallEvent::Auth { task: "agy-login".into(), url: "https://accounts.example.com:8443/x".into(), code: None }),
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
        "PROGRESS::empty phase",
        "BRAIN_READY:",
        "BRAIN_READY:gemini",
        "AUTH:github-device:https://x.test:",
        "AUTH:claude-login:http://plain.test/x:",
        "AUTH:claude-login:https://x.test/a b:",
        "AUTH:claude-login:https://x.test/x:bad code",
        "AUTH:claude-login:",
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
        InstallEvent::Progress { phase: "foundation".into(), label: "Tools".into() },
        InstallEvent::StepOk { id: "brew".into() },
        InstallEvent::StepFail { id: "gh".into(), message: "boom".into() },
        InstallEvent::Touch { label: "a".into() },
        InstallEvent::Touch { label: "b".into() },
        InstallEvent::GhCode { code: "AB12-CD34".into() },
        InstallEvent::Task { id: "github-device".into(), state: TaskKind::YourTurn, detail: "Type your password".into() },
    ] {
        s.apply(&e);
    }
    assert_eq!((s.phase.as_str(), s.label.as_str(), s.touches), ("foundation", "Tools", 2));
    assert_eq!(s.code.as_deref(), Some("AB12-CD34"));
    assert_eq!(s.tasks.first().map(|t| t.detail.as_str()), Some("Type your password"));
    // A retried step replaces its row instead of adding one.
    s.apply(&InstallEvent::StepOk { id: "gh".into() });
    assert_eq!(s.items.len(), 2);
    assert!(s.items.iter().all(|i| i.ok));
    // gh signed in: the code and the page's line are gone.
    s.apply(&InstallEvent::GhDone { login: "abdout".into() });
    assert!(s.code.is_none() && s.tasks.is_empty());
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
    // The command itself is a macOS root shell: its folder and log are POSIX paths, so a Windows
    // host — where `Path` renders them with backslashes — checks only the path above.
    if !cfg!(windows) {
        let sh = privileged_shell(Os::Mac, "ali", &log).unwrap();
        // mkdir first, and the run stops if the folder (or a symlink planted there) already exists.
        assert!(sh.starts_with("mkdir -m 755 '/private/tmp/kun-priv-ab12' || exit 97;"), "{sh}");
        assert!(sh.contains("> '/private/tmp/kun-priv-ab12/out.log' 2>&1"), "{sh}");
    }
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
    assert_eq!(user_command(Os::Mac, root).unwrap(), ("/bin/bash".to_owned(), vec![root.join("bootstrap/from-app-mac.sh").to_string_lossy().into_owned()]));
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
        "https://raw.githubusercontent.com/databayt/kun/main/scripts/web/tasks/codex-device.js",
        "https://raw.githubusercontent.com/databayt/kun/main/scripts/web/tasks/agy-login.js",
        "https://raw.githubusercontent.com/databayt/kun/main/.claude/scripts/bootstrap/brain-mac.sh",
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
    // Every OS gets its own brain script, required.
    for (os, name) in [(Os::Mac, "brain-mac.sh"), (Os::Linux, "brain-linux.sh"), (Os::Windows, "brain-windows.ps1")] {
        let brain = fetch_plan(os, root).into_iter().find(|f| f.url.ends_with(name)).unwrap();
        assert!(brain.required && brain.dest == root.join("bootstrap").join(name), "{name}");
    }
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

    let (adapter, page) = task_sources(&kun, &root, "github-device", None);
    assert_eq!(adapter.as_deref(), Some("window.__kunTask = 'fetched'"));
    assert_eq!(page.unwrap().url, "https://github.com/login/device");

    std::fs::create_dir_all(kun.join("scripts/web/tasks")).unwrap();
    std::fs::write(kun.join("scripts/web/tasks/github-device.js"), "window.__kunTask = 'kun'").unwrap();
    assert_eq!(task_sources(&kun, &root, "github-device", None).0.as_deref(), Some("window.__kunTask = 'kun'"));

    // Nothing fetched: the GitHub page still has its address; an unknown task has none.
    let empty = dir.path().join("none");
    let (adapter, page) = task_sources(&empty, &empty, "github-device", None);
    assert!(adapter.is_none());
    assert_eq!(page.unwrap().url, "https://github.com/login/device");
    assert!(task_sources(&empty, &empty, "claude-login", None).1.is_none());
}

#[test]
fn a_task_script_carries_its_input_as_json() {
    let js = brainstorm::task_step_script(&serde_json::json!({ "code": "AB12-CD34" }));
    assert!(js.contains("t.step({\"code\":\"AB12-CD34\"})"), "{js}");
    assert!(brainstorm::valid_task_id("github-device") && brainstorm::valid_task_id("claude-login"));
    for bad in ["", "-x", "Git", "a b", "../x", "a/b"] {
        assert!(!brainstorm::valid_task_id(bad), "{bad:?}");
    }
    assert_eq!(brainstorm::task_label("github-device"), "web-task-github-device");
}

#[test]
fn a_task_page_may_take_the_address_the_script_printed() {
    let empty = Path::new("/nonexistent/none");
    let (_, page) = task_sources(empty, empty, "claude-login", Some("https://claude.ai/oauth/authorize?x=1"));
    assert_eq!(page.unwrap().url, "https://claude.ai/oauth/authorize?x=1");
    // Never a plain http or a bad id.
    assert!(task_sources(empty, empty, "claude-login", Some("http://claude.ai/x")).1.is_none());
    assert!(task_sources(empty, empty, "Bad_Id", Some("https://x.test")).1.is_none());
    let job = TaskJob::auth("codex-device", "https://auth.openai.com/codex/device", Some("ABCD-12345"));
    assert_eq!(job.input, serde_json::json!({ "code": "ABCD-12345" }));
    assert_eq!(TaskJob::auth("claude-login", "https://x.test", None).input, serde_json::json!({}));
    assert_eq!(TaskJob::github("AB12-CD34").id, "github-device");
}

#[test]
fn the_snapshot_orders_steps_into_their_phases_and_tracks_the_brain() {
    let mut s = InstallSnapshot { running: true, ..InstallSnapshot::default() };
    // Lanes run side by side: a step lands in the phase its own script printed last.
    s.apply_in("brain", &InstallEvent::Progress { phase: "brain".into(), label: "opencode".into() });
    s.apply_in("privileged", &InstallEvent::Progress { phase: "privileged".into(), label: "Developer tools".into() });
    s.apply_in("user", &InstallEvent::Progress { phase: "foundation".into(), label: "Homebrew".into() });
    s.apply_in("privileged", &InstallEvent::StepOk { id: "clt".into() });
    s.apply_in("user", &InstallEvent::StepOk { id: "brew".into() });
    s.apply_in("brain", &InstallEvent::BrainReady { driver: "opencode".into() });
    s.apply_in("brain", &InstallEvent::StepFail { id: "brain.codex".into(), message: "timed out".into() });
    let phase = |id: &str| s.items.iter().find(|i| i.id == id).unwrap().phase.clone();
    assert_eq!((phase("clt").as_str(), phase("brew").as_str(), phase("brain.codex").as_str()), ("privileged", "foundation", "brain"));
    assert_eq!(s.brain, ["opencode"]);
    assert_eq!(s.phases.iter().map(|p| p.phase.as_str()).collect::<Vec<_>>(), ["brain", "privileged", "foundation"]);
    // Phases come back in checklist order whatever order they started in.
    s.apply_in("user", &InstallEvent::Progress { phase: "kun".into(), label: "The kun repository".into() });
    s.apply_in("user", &InstallEvent::Progress { phase: "agents".into(), label: "Agents".into() });
    assert_eq!(s.phases.iter().map(|p| p.phase.as_str()).collect::<Vec<_>>(), ["brain", "privileged", "foundation", "agents", "kun"]);
    assert!(phase_rank("brain") < phase_rank("privileged") && phase_rank("kun") < phase_rank("unknown"));
}

#[test]
fn a_sign_in_shows_its_link_until_the_driver_is_ready() {
    let mut s = InstallSnapshot { running: true, ..InstallSnapshot::default() };
    s.apply_in("brain", &InstallEvent::Auth { task: "codex-device".into(), url: "https://auth.openai.com/codex/device".into(), code: Some("ABCD-12345".into()) });
    s.apply_in("brain", &InstallEvent::Task { id: "codex-device".into(), state: TaskKind::YourTurn, detail: "Sign in".into() });
    assert!(s.needs_person() && s.auth.is_some());
    s.apply_in("brain", &InstallEvent::BrainReady { driver: "codex".into() });
    assert!(s.auth.is_none() && s.tasks.is_empty() && !s.needs_person());
    // A driver that gave up also clears it.
    s.apply_in("brain", &InstallEvent::Auth { task: "claude-login".into(), url: "https://claude.ai/x".into(), code: None });
    s.apply_in("brain", &InstallEvent::StepFail { id: "brain.claude".into(), message: "timed out".into() });
    assert!(s.auth.is_none());
    // Another driver's ready line leaves a sign-in that is still going alone.
    s.apply_in("brain", &InstallEvent::Auth { task: "claude-login".into(), url: "https://claude.ai/x".into(), code: None });
    s.apply_in("brain", &InstallEvent::BrainReady { driver: "opencode".into() });
    assert!(s.auth.is_some());
}

#[test]
fn the_run_plan_is_pick_then_brain_beside_privileged_then_the_bootstrap() {
    let mac = run_plan(Os::Mac, false);
    assert_eq!(mac.parallel, [Lane::Brain, Lane::Privileged], "the brain starts first, with the password step");
    assert_eq!(mac.then, Lane::User);
    // A resume that already did the password step does not ask again.
    assert_eq!(run_plan(Os::Mac, true).parallel, [Lane::Brain]);
    assert_eq!(run_plan(Os::Linux, false).parallel, [Lane::Brain, Lane::Privileged]);
    // Windows has no password step.
    assert_eq!(run_plan(Os::Windows, false).parallel, [Lane::Brain]);
}

#[test]
fn the_brain_script_gets_the_pick() {
    let root = Path::new("/h/.kun/machine/bootstrap");
    assert_eq!(
        brain_command(Os::Mac, root, Pick::Codex).unwrap(),
        ("/bin/bash".to_owned(), vec![root.join("bootstrap/brain-mac.sh").to_string_lossy().into_owned(), "codex".to_owned()])
    );
    assert!(brain_command(Os::Linux, root, Pick::None).unwrap().1.ends_with(&["none".to_owned()]));
    let (ps, args) = brain_command(Os::Windows, root, Pick::Agy).unwrap();
    assert_eq!(ps, "powershell.exe");
    assert_eq!(&args[args.len() - 2..], ["-Pick", "agy"]);
    // The pick is the driver in Settings; none keeps the free opencode.
    assert_eq!(
        [Pick::Codex.driver(), Pick::Claude.driver(), Pick::Agy.driver(), Pick::None.driver()],
        [DriverKind::Codex, DriverKind::Claude, DriverKind::Agy, DriverKind::Opencode]
    );
    assert_eq!(serde_json::to_string(&Pick::Agy).unwrap(), "\"agy\"");
    assert_eq!(serde_json::from_str::<Pick>("\"none\"").unwrap(), Pick::None);
}

#[test]
fn a_failed_step_is_repaired_except_the_brains_own() {
    for id in ["brew", "gh", "claude.cli", "repo.kun", "node"] {
        assert!(should_repair(id), "{id}");
    }
    for id in ["brain", "brain.opencode", "brain.codex", "", "has space", "../x"] {
        assert!(!should_repair(id), "{id}");
    }
}

#[test]
fn a_repair_outcome_becomes_the_rows_words() {
    let ran = RepairOutcome::Ran { brain: "opencode".into() };
    assert_eq!(repair_view(&ran, false), Some(RepairState::Fixed));
    assert!(matches!(repair_view(&ran, true), Some(RepairState::Gave { .. })), "a probe that still fails is not fixed");
    // The brain's last line is kept.
    let failed = RepairOutcome::Failed { message: "first\nthe brain gave up: no network".into() };
    assert_eq!(repair_view(&failed, true), Some(RepairState::Gave { message: "the brain gave up: no network".into() }));
    // Nothing tried: the plain failure text stands.
    assert_eq!(repair_view(&RepairOutcome::NoBrain, true), None);
}

#[test]
fn a_repair_shows_fixing_then_fixed_or_the_last_line() {
    let mut s = InstallSnapshot { running: true, ..InstallSnapshot::default() };
    s.apply(&InstallEvent::StepFail { id: "gh".into(), message: "boom".into() });
    s.apply(&InstallEvent::Repair { id: "gh".into(), state: Some(RepairState::Fixing) });
    assert_eq!(s.items[0].repair, Some(RepairState::Fixing));
    assert!(!s.items[0].ok);
    // Fixed by the brain: the row holds.
    s.apply(&InstallEvent::Repair { id: "gh".into(), state: Some(RepairState::Fixed) });
    assert!(s.items[0].ok && s.items[0].message.is_none());
    // A later STEP_OK on a step that was being repaired also says fixed.
    s.apply(&InstallEvent::StepFail { id: "brew".into(), message: "x".into() });
    s.apply(&InstallEvent::Repair { id: "brew".into(), state: Some(RepairState::Fixing) });
    s.apply(&InstallEvent::StepOk { id: "brew".into() });
    assert_eq!(s.items[1].repair, Some(RepairState::Fixed));
    // A repair that ends after the step already held changes nothing.
    s.apply(&InstallEvent::Repair { id: "brew".into(), state: Some(RepairState::Gave { message: "late".into() }) });
    assert_eq!(s.items[1].repair, Some(RepairState::Fixed));
    // Not tried: the failure text stands.
    s.apply(&InstallEvent::StepFail { id: "node".into(), message: "no".into() });
    s.apply(&InstallEvent::Repair { id: "node".into(), state: Some(RepairState::Fixing) });
    s.apply(&InstallEvent::Repair { id: "node".into(), state: None });
    assert_eq!((s.items[2].repair.clone(), s.items[2].message.as_deref()), (None, Some("no")));
}

#[test]
fn the_saved_stage_round_trips_and_resumes() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(load_state_in(dir.path()), InstallState::default(), "no file reads as nothing saved");
    let mut st = InstallState { pick: Some(Pick::Claude), ..InstallState::default() };
    assert!(st.observe(&InstallEvent::Stage { stage: Stage::Privileged }));
    assert!(st.observe(&InstallEvent::Progress { phase: "privileged".into(), label: "Developer tools".into() }));
    assert!(!st.observe(&InstallEvent::StepOk { id: "clt".into() }), "a step does not rewrite the file");
    st.done.insert("privileged".into());
    save_state_in(dir.path(), &st).unwrap();
    let back = load_state_in(dir.path());
    assert_eq!(back, st);
    assert_eq!(back.last_line, "Developer tools");

    // A restart in the middle carries on by itself, with the pick, and knows the password step is done.
    let mut snap = InstallSnapshot::default();
    back.hydrate(&mut snap);
    assert_eq!((snap.pick, snap.resume, snap.stage), (Some(Pick::Claude), true, Stage::Idle));
    assert_eq!(run_plan(Os::Mac, back.done.contains("privileged")).parallel, [Lane::Brain]);

    // A failed run is shown with its reason and waits for Try again.
    let mut failed = back.clone();
    failed.observe(&InstallEvent::Failed { message: "no network".into() });
    let mut snap = InstallSnapshot::default();
    failed.hydrate(&mut snap);
    assert_eq!((snap.stage, snap.failure.as_deref(), snap.resume), (Stage::Failed, Some("no network"), false));

    // A finished install clears the done lanes so the next one asks for the password again.
    let mut finished = back;
    finished.observe(&InstallEvent::Done);
    assert!(finished.done.is_empty() && !finished.resumable());

    // Nothing picked: nothing to resume, whatever the stage.
    assert!(!InstallState { stage: Stage::Bootstrap, ..InstallState::default() }.resumable());
    // A damaged file reads as nothing saved.
    std::fs::write(dir.path().join("install-state.json"), "{not json").unwrap();
    assert_eq!(load_state_in(dir.path()), InstallState::default());
}

#[test]
fn cancel_kills_the_whole_group() {
    let (program, args) = kill_group_command(4242, false);
    if cfg!(windows) {
        assert_eq!((program, args.last().map(String::as_str)), ("taskkill", Some("/F")));
    } else {
        assert_eq!((program, args), ("kill", vec!["-s".to_owned(), "TERM".to_owned(), "--".to_owned(), "-4242".to_owned()]));
        assert_eq!(kill_group_command(4242, true).1[1], "KILL");
    }
}

#[cfg(unix)]
#[tokio::test]
async fn dropping_a_run_ends_the_scripts_own_children() {
    let dir = tempfile::tempdir().unwrap();
    let pidfile = dir.path().join("child.pid");
    let script = format!("sleep 60 & echo $! > '{}'; wait", pidfile.display());
    let args = ["-c".to_owned(), script];
    let run = run_lines("/bin/sh", &args, |_| false);
    // Let the script start its child, then drop the run (a cancel).
    let _ = tokio::time::timeout(std::time::Duration::from_millis(800), run).await;
    let pid: i32 = std::fs::read_to_string(&pidfile).unwrap().trim().parse().unwrap();
    let alive = |pid: i32| std::process::Command::new("kill").args(["-0", &pid.to_string()]).stderr(std::process::Stdio::null()).status().unwrap().success();
    let mut gone = false;
    for _ in 0..30 {
        if !alive(pid) {
            gone = true;
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    assert!(gone, "the grandchild outlived the cancelled run");
}
