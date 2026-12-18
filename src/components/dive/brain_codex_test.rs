use super::{OFF, Piece, Question, args, input, read, stray, thread};

#[test]
fn every_way_to_act_is_off_and_nothing_is_saved_or_approved() {
    let a = args();
    for f in ["shell_tool", "unified_exec", "apps", "plugins", "computer_use", "browser_use", "multi_agent", "hooks"] {
        assert!(OFF.contains(&f) && a.windows(2).any(|w| w == ["--disable", f]), "{f}");
    }
    for c in ["mcp_servers={}", "sandbox_mode=\"read-only\"", "approval_policy=\"never\"", "forced_login_method=\"chatgpt\"", "web_search=\"disabled\""] {
        assert!(a.windows(2).any(|w| w == ["-c", c]), "{c}");
    }
    let t = thread("sys");
    assert_eq!((t["ephemeral"].as_bool(), t["sandbox"].as_str(), t["approvalPolicy"].as_str(), t["baseInstructions"].as_str()), (Some(true), Some("read-only"), Some("never"), Some("sys")));
}

#[test]
fn no_api_key_or_other_address_is_passed_on() {
    for k in ["OPENAI_API_KEY", "OPENAI_BASE_URL", "CODEX_API_KEY", "AZURE_OPENAI_API_KEY"] {
        assert!(stray(k), "{k}");
    }
    assert!(!stray("PATH") && !stray("CODEX_HOME"));
}

#[test]
fn the_picture_goes_as_a_data_address_after_the_text() {
    let i = input(&Question { text: "t".into(), picture: Some(("QUJD".into(), "image/png".into())) });
    assert_eq!(i[0]["text"], "t");
    assert_eq!(i[1]["url"], "data:image/png;base64,QUJD");
}

#[test]
fn only_the_answer_is_read_and_anything_else_is_refused() {
    assert_eq!(read(r#"{"method":"item/agentMessage/delta","params":{"delta":"op"}}"#), Piece::Text("op".into()));
    assert_eq!(read(r#"{"method":"item/started","params":{"item":{"type":"agentMessage"}}}"#), Piece::Other);
    assert!(matches!(read(r#"{"method":"item/started","params":{"item":{"type":"commandExecution"}}}"#), Piece::Refused(w) if w.contains("commandExecution")));
    assert!(matches!(read(r#"{"method":"item/started","params":{"item":{"type":"mcpToolCall"}}}"#), Piece::Refused(_)));
    assert!(matches!(read(r#"{"id":7,"method":"item/commandExecution/requestApproval","params":{}}"#), Piece::Asked(_, m) if m.contains("requestApproval")));
    assert_eq!(read(r#"{"method":"turn/started","params":{"turn":{"id":"t1"}}}"#), Piece::Turn("t1".into()));
    assert_eq!(read(r#"{"method":"turn/completed","params":{"turn":{"status":"completed"}}}"#), Piece::End(Ok(())));
    assert_eq!(read(r#"{"method":"turn/completed","params":{"turn":{"status":"failed","error":{"message":"usage limit"}}}}"#), Piece::End(Err("usage limit".into())));
    assert_eq!(read(r#"{"id":2,"result":{"thread":{"id":"x"}}}"#), Piece::Reply(2, Ok(serde_json::json!({"thread":{"id":"x"}}))));
    assert_eq!(read(r#"{"id":2,"error":{"message":"no"}}"#), Piece::Reply(2, Err("no".into())));
    assert_eq!(read("noise"), Piece::Other);
}

/// The real `ChatGPT` on a made-up screen, as the Claude test does: nothing on this computer is read or touched.
#[tokio::test]
#[ignore = "uses the person's ChatGPT plan"]
async fn the_real_planner_answers_in_commands() {
    use crate::dive::{brain::Brain as _, prompt};
    let start = std::time::Instant::now();
    let mut c = super::Codex::start(&prompt::system()).await.unwrap();
    println!("start {:.1}s", start.elapsed().as_secs_f32());
    let scenes = [
        (Some("افتح TextEdit واكتب فيه: مرحبا"), prompt::Scene { front: Some("Finder".into()), ..Default::default() }, vec![]),
        (None, prompt::Scene { app: Some("TextEdit".into()), front: None, list: "#0 Window \"Untitled\"\n#1 TextArea \"\"\n#2 Button \"Bold\"".into() }, vec!["open \"TextEdit\": done".to_owned()]),
        (None, prompt::Scene { app: Some("TextEdit".into()), front: None, list: "#0 Window \"Untitled\"\n#1 TextArea \"مرحبا\"\n#2 Button \"Bold\"".into() }, vec!["type #1: done".to_owned()]),
    ];
    for (task, scene, results) in scenes {
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        let t = std::time::Instant::now();
        c.ask(Question { text: prompt::turn(task, &scene, &results), picture: None }, tx).await.unwrap();
        let mut said = String::new();
        while let Some(s) = rx.recv().await {
            said.push_str(&s);
        }
        println!("{:.1}s {said:?}", t.elapsed().as_secs_f32());
        assert!(!said.trim().is_empty());
    }
}
