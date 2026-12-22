use super::{Piece, args, message, read, stray};

#[test]
fn it_has_no_tools_settings_or_session_and_is_not_in_plan_mode() {
    let a = args("sonnet", "sys");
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
    let m = message("a\nb", Some(&("QUJD".into(), "image/png".into())));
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
