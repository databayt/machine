use super::*;
use crate::driver::{DriverKind, PermissionMode, args_for};

fn job(extra: &[&str]) -> Job {
    Job { seat: None, thread: None, job_id: "j".into(), driver: DriverKind::Claude, prompt: "-hey\n\"you\"".into(), cwd: "/tmp".into(), session: Some("s1".into()), timeout_secs: None, extra_args: extra.iter().map(|s| (*s).to_owned()).collect(), env: Vec::new(), permission_mode: PermissionMode::Auto }
}

#[test]
fn a_piped_run_reads_its_message_from_stdin_and_any_other_from_the_command_line() {
    let piped_job = job(&[PROMPT_FLAG, PIPE]);
    assert!(piped(&piped_job) && !piped(&job(&[])));
    let args = args_for(&piped_job).unwrap();
    assert!(args.windows(2).any(|w| w == ["--input-format", "stream-json"]) && args.windows(2).any(|w| w == [PROMPT_FLAG, PIPE]));
    assert!(args.windows(2).any(|w| w == ["--resume", "s1"]) && !args.iter().any(|a| a == "--" || a.contains("hey")), "{args:?}");
    let plain = args_for(&job(&[])).unwrap();
    assert!(plain.ends_with(&["--".to_owned(), "-hey\n\"you\"".to_owned()]) && !plain.contains(&"--input-format".to_owned()));
    let line = message(&piped_job.prompt);
    assert!(!line.contains('\n'), "one message, one line");
    assert_eq!(serde_json::from_str::<Value>(&line).unwrap()["message"]["content"], "-hey\n\"you\"");
}

#[test]
fn only_a_real_permission_request_is_a_question() {
    let asked = r#"{"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"ls"}}}"#;
    assert_eq!(question(asked), Some(("r1".into(), "Bash".into(), json!({ "command": "ls" }))));
    // Text that only talks about one, another request, a broken line.
    assert_eq!(question(r#"{"type":"assistant","message":{"content":[{"type":"text","text":"a \"control_request\" line"}]}}"#), None);
    assert_eq!(question(r#"{"type":"control_request","request_id":"r2","request":{"subtype":"hook_callback"}}"#), None);
    assert_eq!(question(r#"{"type":"control_request""#), None);
    let back: Value = serde_json::from_str(&reply("r1", &json!({ "behavior": "deny", "message": "no" }))).unwrap();
    assert_eq!(back["response"]["request_id"], "r1");
    assert_eq!(back["response"]["response"]["behavior"], "deny");
}

#[cfg(unix)]
#[tokio::test]
async fn a_run_nobody_started_is_refused_over_the_pipe_and_closing_it_ends_the_program() {
    use tokio::io::{AsyncBufReadExt as _, BufReader};
    // `cat` gives back what it is sent and ends when its input closes.
    let mut child = tokio::process::Command::new("cat").stdin(std::process::Stdio::piped()).stdout(std::process::Stdio::piped()).spawn().unwrap();
    let mut out = BufReader::new(child.stdout.take().unwrap()).lines();
    let mut pipe = Pipe::open(child.stdin.take().unwrap(), &job(&[PROMPT_FLAG, PIPE]));
    assert!(out.next_line().await.unwrap().unwrap().contains("\"user\""));
    assert!(pipe.take(r#"{"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"ls"}}}"#));
    let back: Value = serde_json::from_str(&out.next_line().await.unwrap().unwrap()).unwrap();
    assert_eq!(back["response"]["response"]["behavior"], "deny", "no yes without the person: {back}");
    assert!(!pipe.take(r#"{"type":"assistant"}"#));
    drop(pipe);
    assert!(child.wait().await.unwrap().success());
}

#[test]
fn kuns_servers_go_over_the_pipe_and_a_free_run_keeps_its_strict_file() {
    let own = job(&[MCP_FLAG, "/x/mcp.json"]);
    assert!(piped(&own), "a run that only reads waits for no server either");
    assert!(!args_for(&own).unwrap().iter().any(|a| a == MCP_FLAG || a == "/x/mcp.json"));
    let free = job(&[MCP_FLAG, "/x/mcp.json", STRICT_MCP, "on"]);
    assert!(!piped(&free) && args_for(&free).unwrap().windows(2).any(|w| w == [MCP_FLAG, "/x/mcp.json"]));
    let file = json!({ "mcpServers": { "peers": { "command": "/x/Kun", "args": ["--mcp", "peers"], "env": { "KUN_BUS_RUN": "${KUN_BUS_RUN}" } } } }).to_string();
    let line: Value = serde_json::from_str(&add_servers(&file, "tok1").unwrap()).unwrap();
    assert_eq!(line["request"]["subtype"], "mcp_set_servers");
    assert_eq!(line["request"]["servers"]["peers"]["env"]["KUN_BUS_RUN"], "tok1");
    assert!(add_servers(&file.replace("${KUN_BUS_RUN}", "${HOME}"), "tok1").is_none() && add_servers("not json", "t").is_none());
}

#[test]
fn background_work_is_read_from_the_whole_list() {
    let line = |tasks: &str| format!(r#"{{"type":"system","subtype":"background_tasks_changed","tasks":{tasks}}}"#);
    assert_eq!(background(&line(r#"[{"task_id":"b1"}]"#)), Some(true));
    assert_eq!(background(&line("[]")), Some(false));
    assert_eq!(background(r#"{"type":"assistant","text":"\"background_tasks_changed\""}"#), None);
}
