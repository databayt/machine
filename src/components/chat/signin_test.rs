use super::*;

#[test]
fn the_link_is_read_past_the_terminal_codes_and_only_from_anthropics_hosts() {
    let shown = "\u{1b}]8;;https://claude.ai/oauth/authorize?a=1\u{7}https://claude.ai/oauth/authorize?a=1\u{1b}]8;;\u{7}";
    assert_eq!(link_in(shown).as_deref(), Some("https://claude.ai/oauth/authorize?a=1"));
    assert_eq!(link_in("visit: https://claude.com/cai/oauth?x=2 now").as_deref(), Some("https://claude.com/cai/oauth?x=2"));
    for bad in ["https://claude.ai.evil.example/x", "https://evil.example/?https=claude.ai", "http://claude.ai/x", "Opening browser to sign in…"] {
        assert_eq!(link_in(bad), None, "{bad}");
    }
}

#[test]
fn a_code_is_one_plain_line() {
    assert_eq!(clean_code("  abc#def \n").as_deref(), Some("abc#def"));
    for bad in ["", "a b", "a\nb", "رمز"] {
        assert_eq!(clean_code(bad), None, "{bad:?}");
    }
    assert_eq!(clean_code(&"x".repeat(CODE_MAX + 1)), None);
}

/// A stand-in `claude`: prints the link, then ends well only when it is given `good#code`.
#[cfg(unix)]
fn fake() -> (tempfile::TempDir, std::path::PathBuf) {
    use std::os::unix::fs::PermissionsExt as _;
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("claude");
    std::fs::write(&path, "#!/bin/sh\necho 'visit: https://claude.ai/oauth/authorize?a=1'\nwhile read c; do [ \"$c\" = 'good#code' ] && exit 0; echo \"That doesn't look like the full code.\"; done\nexit 1\n").unwrap();
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
    (dir, path)
}

#[cfg(unix)]
#[tokio::test]
async fn a_code_finishes_the_sign_in_and_closing_the_card_ends_it() {
    let (_dir, path) = fake();
    let heard = std::sync::Arc::new(Mutex::new(Vec::<String>::new()));
    let log = heard.clone();
    let channel = Channel::new(move |b| {
        if let tauri::ipc::InvokeResponseBody::Json(j) = b {
            log.lock().unwrap().push(j);
        }
        Ok(())
    });
    let (tx, mut rx) = mpsc::channel(4);
    tx.send("half".to_owned()).await.unwrap();
    tx.send("good#code".to_owned()).await.unwrap();
    assert_eq!(login(&path, &[], &mut rx, &channel).await, Some(true));
    assert!(heard.lock().unwrap().iter().any(|j| j.contains("oauth/authorize")));

    let (tx, mut rx) = mpsc::channel(4);
    drop(tx);
    let ended = tokio::time::timeout(Duration::from_secs(5), login(&path, &[], &mut rx, &channel)).await;
    assert_eq!(ended.unwrap(), Some(false));
}
