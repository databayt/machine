use super::{Piece, Question, args, message, read, stray};

#[test]
fn the_planner_has_no_tools_settings_or_session_and_is_not_in_plan_mode() {
    let a = args("sys");
    for pair in [["--tools", ""], ["--setting-sources", ""], ["--permission-mode", "default"], ["--model", "sonnet"], ["--system-prompt", "sys"]] {
        assert!(a.windows(2).any(|w| w == pair), "{pair:?}");
    }
    assert!(a.iter().any(|x| x == "--strict-mcp-config") && a.iter().any(|x| x == "--no-session-persistence"));
}

#[test]
fn nothing_in_the_environment_can_move_the_request_or_the_bill() {
    for k in ["ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK"] {
        assert!(stray(k), "{k}");
    }
    assert!(!stray("PATH") && !stray("CLAUDE_CONFIG_DIR"));
}

#[test]
fn a_turn_is_one_line_with_the_picture_after_the_text() {
    let m = message(&Question { text: "a\nb".into(), picture: Some(("QUJD".into(), "image/png".into())) });
    assert_eq!(m.matches('\n').count(), 1);
    let v: serde_json::Value = serde_json::from_str(&m).unwrap();
    assert_eq!(v["message"]["content"][0]["text"], "a\nb");
    assert_eq!(v["message"]["content"][1]["source"]["media_type"], "image/png");
}

#[test]
fn only_text_and_the_end_are_read() {
    assert_eq!(read(r#"{"type":"stream_event","event":{"delta":{"type":"text_delta","text":"op"}}}"#), Piece::Text("op".into()));
    assert_eq!(read(r#"{"type":"stream_event","event":{"delta":{"type":"thinking_delta","thinking":"x"}}}"#), Piece::Other);
    // The whole message comes again at the end of a turn: it must not run twice.
    assert_eq!(read(r#"{"type":"assistant","message":{"content":[{"type":"text","text":"open"}]}}"#), Piece::Other);
    assert_eq!(read(r#"{"type":"result","is_error":false,"result":"ok"}"#), Piece::End(Ok(())));
    assert_eq!(read(r#"{"type":"result","is_error":true,"result":"limit reached"}"#), Piece::End(Err("limit reached".into())));
    assert_eq!(read("noise"), Piece::Other);
}

/// The real Claude on a made-up screen: nothing on this computer is read or touched. Run by hand.
#[tokio::test]
#[ignore = "uses the person's Claude plan"]
async fn the_real_planner_answers_in_commands() {
    use crate::dive::{brain::Brain as _, line::Feed, prompt};
    let mut c = super::Claude::start(&prompt::system()).unwrap();
    // `KUN_IDLE=290`: does a planner that waited that long still answer.
    let idle = std::env::var("KUN_IDLE").ok().and_then(|s| s.parse().ok()).unwrap_or(6);
    tokio::time::sleep(std::time::Duration::from_secs(idle)).await;
    let scenes = [
        (Some("افتح TextEdit واكتب فيه: مرحبا"), prompt::Scene { front: Some("Finder".into()), ..Default::default() }, vec![]),
        (None, prompt::Scene { app: Some("TextEdit".into()), front: None, list: "#0 Window \"Untitled\"\n#1 TextArea \"\"\n#2 Button \"Bold\"".into() }, vec!["open \"TextEdit\": done".to_owned()]),
        (None, prompt::Scene { app: Some("TextEdit".into()), front: None, list: "#0 Window \"Untitled\"\n#1 TextArea \"مرحبا\"\n#2 Button \"Bold\"".into() }, vec!["type #1: done".to_owned()]),
    ];
    for (task, scene, results) in scenes {
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        let start = std::time::Instant::now();
        c.ask(Question { text: prompt::turn(task, &scene, &results), picture: None }, tx).await.unwrap();
        let mut feed = Feed::default();
        let mut lines = Vec::new();
        while let Some(t) = rx.recv().await {
            lines.extend(feed.push(&t));
        }
        lines.extend(feed.finish());
        eprintln!("{:?} {lines:?}", start.elapsed());
        assert!(!lines.is_empty() && lines.iter().all(Result::is_ok), "{lines:?}");
    }
}
