use std::path::PathBuf;

use super::*;

fn env(k: &str) -> Option<String> {
    match k {
        "TOKEN" => Some("sekret".into()),
        "EMPTY" => Some(String::new()),
        _ => None,
    }
}

#[test]
fn expands_variables_and_defaults() {
    assert_eq!(expand("Bearer ${TOKEN}", &env), "Bearer sekret");
    assert_eq!(expand("${NOPE:-fallback}/x", &env), "fallback/x");
    assert_eq!(expand("${EMPTY:-d}", &env), "d");
    assert_eq!(expand("a${NOPE}b", &env), "ab");
    assert_eq!(expand("unterminated ${TOKEN", &env), "unterminated ${TOKEN");
    assert_eq!(expand("no vars", &env), "no vars");
}

#[test]
fn parses_stdio_and_http_entries() {
    let text = r#"{"mcpServers":{
        "files":{"command":"npx","args":["-y","srv","${TOKEN}"],"env":{"K":"${TOKEN}"},"$note":"x","description":"d"},
        "web":{"type":"http","url":"https://x/${TOKEN}","headers":{"Authorization":"Bearer ${TOKEN}"}},
        "old":{"type":"sse","url":"https://y"},
        "bare":{"url":"https://z"},
        "junk":{"type":"stdio"}
    }}"#;
    let (specs, bad) = parse(text, &env).unwrap();
    let names: Vec<&str> = specs.iter().map(|s| s.name.as_str()).collect();
    assert_eq!(names, ["bare", "files", "old", "web"], "serde_json maps are sorted");
    let files = specs.iter().find(|s| s.name == "files").unwrap();
    assert_eq!(files.transport, Transport::Stdio { command: "npx".into(), args: vec!["-y".into(), "srv".into(), "sekret".into()], env: vec![("K".into(), "sekret".into())] });
    let web = specs.iter().find(|s| s.name == "web").unwrap();
    assert_eq!(web.transport, Transport::Http { url: "https://x/sekret".into(), headers: vec![("Authorization".into(), "Bearer sekret".into())] });
    assert_eq!(bad.len(), 1);
    assert_eq!(bad[0].name, "junk");
    assert!(!bad[0].ok);
}

#[test]
fn bad_json_is_an_error() {
    assert!(parse("{nope", &env).is_err());
    assert_eq!(parse("{}", &env).unwrap().0.len(), 0);
}

#[test]
fn load_merges_project_then_files_and_never_fails() {
    let dir = std::env::temp_dir().join(format!("kun-mcp-cfg-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join(".mcp.json"), r#"{"mcpServers":{"a":{"command":"from-project"},"b":{"command":"b"}}}"#).unwrap();
    let extra = dir.join("extra.json");
    std::fs::write(&extra, r#"{"mcpServers":{"a":{"command":"from-file"}}}"#).unwrap();
    let broken = dir.join("broken.json");
    std::fs::write(&broken, "{").unwrap();
    let missing = PathBuf::from("/nonexistent/kun/mcp.json");
    let (specs, bad) = load(&[extra, broken, missing], &dir, &env);
    let a = specs.iter().find(|s| s.name == "a").unwrap();
    assert_eq!(a.transport, Transport::Stdio { command: "from-file".into(), args: vec![], env: vec![] }, "an explicit file beats .mcp.json");
    assert_eq!(specs.len(), 2);
    assert_eq!(bad.len(), 2, "a broken and a missing file are reported, not fatal");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn no_project_file_is_fine() {
    let (specs, bad) = load(&[], &PathBuf::from("/nonexistent/kun"), &env);
    assert!(specs.is_empty() && bad.is_empty());
}

#[test]
fn names_are_clean_and_capped() {
    assert_eq!(tool_name("kun-computer", "left_click"), "mcp__kun-computer__left_click");
    assert_eq!(tool_name("my server", "a.b/c"), "mcp__my_server__a_b_c");
    assert_eq!(tool_name("s", &"x".repeat(100)).len(), 64);
}

#[test]
fn status_labels() {
    assert_eq!(McpStatus { name: "a".into(), ok: true, detail: "3 tools".into() }.label(), "a");
    assert_eq!(McpStatus::failed("a", "boom").label(), "a (failed: boom)");
}
