use super::*;

#[test]
fn a_line_loses_its_colours_and_link_codes() {
    assert_eq!(plain("   \u{1b}[94mhttps://auth.openai.com/codex/device\u{1b}[0m"), "   https://auth.openai.com/codex/device");
    let shown = "\u{1b}]8;;https://claude.ai/o?a=1\u{7}https://claude.ai/o?a=1\u{1b}]8;;\u{7}";
    assert_eq!(plain(shown), "https://claude.ai/o?a=1");
    assert_eq!(plain("\u{1b}]8;;https://x.y\u{1b}\\here\u{1b}]8;;\u{1b}\\"), "here");
}

#[test]
fn an_address_counts_only_on_the_agents_own_hosts() {
    let hosts = cli("codex-device").unwrap().hosts;
    assert_eq!(link_in("open https://auth.openai.com/codex/device now", hosts).as_deref(), Some("https://auth.openai.com/codex/device"));
    for bad in ["https://auth.openai.com.evil.example/x", "https://evil.example/https://auth.openai.com", "http://auth.openai.com/", "none"] {
        assert_eq!(link_in(bad, hosts), None, "{bad}");
    }
}

#[test]
fn only_a_line_that_is_a_code_is_one() {
    assert_eq!(code_in("   ABCD-12345 ").as_deref(), Some("ABCD-12345"));
    assert_eq!(code_in("ABCD-1234").as_deref(), Some("ABCD-1234"));
    for bad in ["code ABCD-1234", "abcd-1234", "ABCD-123456", "one-time", ""] {
        assert_eq!(code_in(bad), None, "{bad}");
    }
}

#[test]
fn a_page_code_is_one_plain_line() {
    assert_eq!(shown_code("code:abc#def").as_deref(), Some("abc#def"));
    for bad in ["abc", "code:", "code:a b", "code:a\nb"] {
        assert_eq!(shown_code(bad), None, "{bad:?}");
    }
}

/// A stand-in agent: a shell script.
#[cfg(unix)]
fn fake(body: &str) -> (tempfile::TempDir, PathBuf) {
    use std::os::unix::fs::PermissionsExt as _;
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("agent");
    std::fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
    (dir, path)
}

#[cfg(unix)]
#[tokio::test]
async fn the_code_the_page_shows_finishes_the_cli_and_a_wrong_one_does_not() {
    let (_dir, path) = fake("echo 'visit: https://claude.ai/oauth?a=1'\nwhile read c; do [ \"$c\" = 'good#code' ] && exit 0; done\nexit 1");
    let claude = cli("claude-login").unwrap();
    assert_eq!(start_with(claude, &path, &[]).await.unwrap(), "https://claude.ai/oauth?a=1");
    assert_eq!(ended("claude-login"), None);
    assert!(!finish_within("claude-login", Some("half".to_owned()), Duration::from_millis(200)).await);
    assert!(finish_within("claude-login", Some("good#code".to_owned()), Duration::from_secs(5)).await);
    assert_eq!(ended("claude-login"), Some(true));
    cancel("claude-login");
    assert_eq!(ended("claude-login"), None);
}

#[cfg(unix)]
#[tokio::test]
async fn a_device_code_goes_to_the_page_and_closing_the_page_ends_the_cli() {
    let (dir, path) = fake("echo $$ > \"$(dirname \"$0\")/pid\"\necho 'https://auth.openai.com/codex/device' >&2\necho '   ABCD-12345'\nexec sleep 60");
    let codex = cli("codex-device").unwrap();
    // The script needs `dirname` and `sleep`.
    start_with(codex, &path, &[PathBuf::from("/usr/bin"), PathBuf::from("/bin")]).await.unwrap();
    assert_eq!(input("codex-device"), serde_json::json!({ "code": "ABCD-12345" }));
    let pid = std::fs::read_to_string(dir.path().join("pid")).unwrap().trim().to_owned();
    cancel("codex-device");
    assert_eq!(input("codex-device"), serde_json::json!({}));
    for _ in 0..50 {
        if !std::process::Command::new("kill").args(["-0", &pid]).stderr(Stdio::null()).status().unwrap().success() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    panic!("the CLI is still running");
}

#[cfg(unix)]
#[tokio::test]
async fn an_agent_that_prints_no_address_is_an_error() {
    let (_dir, path) = fake("echo 'https://evil.example/login'\nexit 0");
    let hermes = cli("hermes-login").unwrap();
    assert!(start_with(hermes, &path, &[]).await.unwrap_err().to_string().contains("no sign-in page"));
}

/// The installed agents, against scratch folders, so no real sign-in is touched: nobody signs in, each only has to print
/// an address (and a code) this file can read.
#[tokio::test]
#[ignore = "starts the installed agents: set CLAUDE_CONFIG_DIR, CODEX_HOME and HERMES_HOME to scratch folders"]
async fn the_installed_agents_print_what_kun_reads() {
    for key in ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "HERMES_HOME"] {
        assert!(std::env::var_os(key).is_some(), "{key} must name a scratch folder");
    }
    for c in &CLIS {
        let link = start(c).await.unwrap_or_else(|e| panic!("{}: {e}", c.task));
        assert!(link_in(&link, c.hosts).is_some(), "{}", c.task);
        assert_eq!(input(c.task).get("code").is_some(), c.prints_code, "{}", c.task);
        assert_eq!(ended(c.task), None, "{} waits for the person", c.task);
        cancel(c.task);
    }
}
