use super::*;
use crate::driver::{self, Job, PermissionMode};

fn names(file: &str) -> Vec<String> {
    let v: Value = serde_json::from_str(&std::fs::read_to_string(file).unwrap()).unwrap();
    v["mcpServers"].as_object().unwrap().keys().cloned().collect()
}

fn scratch(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("kun-servers-{tag}-{}", std::process::id()));
    let kun = dir.join("kun");
    std::fs::create_dir_all(kun.join(".claude")).unwrap();
    std::fs::write(kun.join(".claude/mcp.json"), r#"{"mcpServers":{"kun":{"type":"http","url":"https://kun.databayt.org/mcp"},"gmail":{"type":"http","url":"https://mail.example/mcp"}}}"#).unwrap();
    dir
}

#[test]
fn a_claude_run_gets_peers_and_secret_and_permit_only_when_it_asks() {
    let claude = DriverKind::Claude;
    assert_eq!(own_for(claude, false, false), ["peers", "secret"]);
    assert_eq!(own_for(claude, false, true), ["permit", "peers", "secret"]);
    assert_eq!(own_for(claude, true, true), ["permit"], "a free route never gets peers or secret");
    assert!(own_for(DriverKind::Codex, false, true).is_empty());
    let body = config_body(Path::new("/Applications/Kun.app/Contents/MacOS/Kun"), &["peers"], None);
    assert_eq!(body["mcpServers"]["peers"]["args"], json!(["--mcp", "peers"]));
    assert_eq!(body["mcpServers"]["peers"]["env"][BUS_ENV], format!("${{{BUS_ENV}}}"), "the variable, never a token");
}

#[test]
fn one_file_one_flag_and_a_free_run_sees_kun_and_nothing_else() {
    let dir = scratch("one");
    let (kun, app) = (dir.join("kun"), Path::new("/x/Kun"));
    let paid = mcp_extras(DriverKind::Claude, false, PermissionMode::Manual, Some(&kun), &dir, Some(app)).unwrap();
    assert_eq!(paid.iter().filter(|f| *f == "--mcp-config").count(), 1);
    assert_eq!(names(&paid[1]), ["peers", "permit", "secret"]);
    assert_eq!(paid[2..], ["--permission-prompt-tool", "mcp__permit__ask"]);
    let free = mcp_extras(DriverKind::Claude, true, PermissionMode::ReadOnly, Some(&kun), &dir, Some(app)).unwrap();
    assert_eq!(names(&free[1]), ["kun"]);
    assert_eq!(free[2..], ["--strict-mcp-config", "on"]);
    let bare = mcp_extras(DriverKind::Claude, true, PermissionMode::ReadOnly, None, &dir, Some(app)).unwrap();
    assert!(names(&bare[1]).is_empty(), "no catalog: nothing, never everything");
    assert!(mcp_extras(DriverKind::Codex, false, PermissionMode::Auto, Some(&kun), &dir, Some(app)).unwrap().is_empty());
    assert!(mcp_extras(DriverKind::Claude, false, PermissionMode::Bypass, Some(&kun), &dir, None).unwrap().is_empty(), "no program: the run goes without them");
    assert!(mcp_extras(DriverKind::Claude, false, PermissionMode::Manual, Some(&kun), &dir, None).is_err(), "a mode that asks needs somebody to answer");
    // The switch reaches the command line alone, and a full run fits the driver's limit.
    let mut extras: Vec<String> = (0..16).flat_map(|i| ["--add-dir".to_owned(), format!("/r/{i}")]).collect();
    extras.extend(["--settings", "/s.json", "--model", "opus", "--effort", "high", "--append-system-prompt", "ctx"].map(String::from));
    extras.extend(free);
    extras.extend(["--permission-prompt-tool".to_owned(), "mcp__permit__ask".to_owned()]);
    let job = Job { seat: None, thread: None, job_id: "j".into(), driver: DriverKind::Claude, prompt: "hi".into(), cwd: "/tmp".into(), session: None, timeout_secs: None, extra_args: extras, env: Vec::new(), permission_mode: PermissionMode::AcceptEdits };
    let args = driver::args_for(&job).unwrap();
    let at = args.iter().position(|a| a == "--strict-mcp-config").unwrap();
    assert_ne!(args.get(at + 1).map(String::as_str), Some("on"));
    let mut bad = job.clone();
    bad.extra_args = vec!["--strict-mcp-config".into(), "off".into()];
    assert!(driver::validate_extras(&bad).is_err());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn every_run_that_acts_or_plans_can_ask_the_person() {
    let dir = scratch("every");
    for mode in [PermissionMode::Auto, PermissionMode::Bypass, PermissionMode::Plan] {
        let flags = mcp_extras(DriverKind::Claude, false, mode, None, &dir, Some(Path::new("/x/Kun"))).unwrap();
        assert!(flags.contains(&"--permission-prompt-tool".to_owned()), "{mode:?}");
    }
    let reads = mcp_extras(DriverKind::Claude, false, PermissionMode::ReadOnly, None, &dir, Some(Path::new("/x/Kun"))).unwrap();
    assert!(!reads.contains(&"--permission-prompt-tool".to_owned()));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn an_accepted_plan_never_gives_a_read_only_profile_bypass() {
    use crate::{chat::setup::after_plan, profile::CodeAccess};
    assert_eq!(after_plan(PermissionMode::Bypass, CodeAccess::Write, false), PermissionMode::Bypass);
    assert_eq!(after_plan(PermissionMode::Bypass, CodeAccess::Read, false), PermissionMode::Auto);
    assert_eq!(after_plan(PermissionMode::Plan, CodeAccess::Write, false), PermissionMode::Auto);
    assert_eq!(after_plan(PermissionMode::Auto, CodeAccess::Write, true), PermissionMode::AcceptEdits);
}
