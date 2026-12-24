//! One question to Claude with no chat: no tools, no settings or hooks, no MCP servers and no saved session, so a small one
//! costs a couple of thousand tokens and nothing of it shows in Sessions. The flags are fixed here; a [`super::Job`]
//! cannot ask for them. [`ask`] is the small question beside a chat; [`answer`] takes an effort and says why it failed.

use std::{process::Stdio, time::Duration};

use tokio::{
    io::{AsyncBufReadExt as _, AsyncWriteExt as _, BufReader},
    process::Command,
};

use super::{DriverKind, Event, command_for, find_driver, own_session_markers, parse_line, run_path, search_dirs};

/// The exact argv. `system` replaces Claude Code's own system prompt. Without a prompt Claude reads it from stdin.
#[must_use]
pub fn args(model: &str, effort: &str, system: &str, prompt: Option<&str>) -> Vec<String> {
    let mut a = [
        "-p", "--output-format", "stream-json", "--verbose", "--permission-mode", "plan", "--model", model, "--effort", effort,
        "--no-session-persistence", "--strict-mcp-config", "--setting-sources", "", "--tools", "", "--system-prompt", system,
    ]
    .map(str::to_owned)
    .to_vec();
    if let Some(p) = prompt {
        a.extend(["--".to_owned(), p.to_owned()]);
    }
    a
}

/// What one line of the output says: `None` before the end, then the answer, or Claude's own words when it failed.
fn ended(line: &str) -> Option<Result<String, String>> {
    parse_line(DriverKind::Claude, line).into_iter().find_map(|e| match e {
        Event::Done { ok, result, .. } => {
            let said = result.map(|r| r.trim().to_owned()).filter(|r| !r.is_empty());
            Some(if ok { said.ok_or_else(|| "Claude answered nothing".to_owned()) } else { Err(said.unwrap_or_else(|| "Claude did not answer".to_owned())) })
        }
        _ => None,
    })
}

/// Starts one question and reads to its end. The process ends with the call: it is not waited for, because it takes about
/// 0.9 s to leave after it has answered (22 Dec, 48 calls).
async fn start(argv: Vec<String>, stdin: Option<String>, limit: Duration) -> Result<String, String> {
    let _busy = crate::health::busy();
    let dirs = search_dirs();
    let claude = find_driver(DriverKind::Claude, &dirs).ok_or("Claude is not installed on this computer")?;
    let (program, lead) = command_for(&claude);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    for key in own_session_markers() {
        cmd.env_remove(key);
    }
    cmd.env("PATH", run_path(&dirs))
        .args(&lead)
        .args(argv)
        .current_dir(std::env::temp_dir())
        .stdin(if stdin.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    let mut child = cmd.spawn().map_err(|e| format!("could not start Claude: {e}"))?;
    let pipe = child.stdin.take();
    let mut lines = BufReader::new(child.stdout.take().ok_or("could not read from Claude")?).lines();
    let writing = async {
        if let (Some(mut to), Some(text)) = (pipe, stdin) {
            let _ = to.write_all(text.as_bytes()).await;
            let _ = to.shutdown().await;
        }
    };
    let reading = async {
        while let Ok(Some(line)) = lines.next_line().await {
            if let Some(end) = ended(&line) {
                return end;
            }
        }
        Err("Claude stopped before it answered".to_owned())
    };
    tokio::time::timeout(limit, async { tokio::join!(writing, reading).1 })
        .await
        .map_err(|_| format!("Claude took longer than {} s", limit.as_secs()))?
}

/// Asks, and gives up quietly: no Claude here, a failure and a timeout are all `None`.
pub async fn ask(model: &str, system: &str, prompt: &str, limit: Duration) -> Option<String> {
    start(args(model, "low", system, Some(prompt)), None, limit).await.ok()
}

/// A longer piece of work with an effort of its own. The prompt goes in on stdin: a command line on Windows holds 32 KB.
///
/// # Errors
/// On a model or effort that is not one, and with Claude's own words when it did not answer (a limit, a sign-in).
pub async fn answer(model: &str, effort: &str, system: &str, prompt: String, limit: Duration) -> Result<String, String> {
    if !model.starts_with("claude-") || !super::valid_model_id(model) || !super::valid_effort(effort) {
        return Err(format!("this model may not be asked: {model} {effort}"));
    }
    start(args(model, effort, system, None), Some(prompt), limit).await
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::{answer, args, ended};

    #[test]
    fn the_small_question_has_no_tools_settings_or_session() {
        let a = args("haiku", "low", "sys\nline", Some("-hi"));
        for pair in [["--tools", ""], ["--setting-sources", ""], ["--model", "haiku"], ["--effort", "low"], ["--permission-mode", "plan"], ["--system-prompt", "sys\nline"]] {
            assert!(a.windows(2).any(|w| w == pair), "{pair:?}");
        }
        assert!(a.iter().any(|x| x == "--no-session-persistence") && a.iter().any(|x| x == "--strict-mcp-config"));
        // A prompt that starts with a dash is never read as a flag.
        assert_eq!(a[a.len() - 2..], ["--", "-hi"]);
        // One that comes on stdin is not in the argv at all.
        let b = args("claude-opus-5-6", "high", "sys", None);
        assert!(b.windows(2).any(|w| w == ["--effort", "high"]) && b.last().is_some_and(|x| x == "sys"));
    }

    #[tokio::test]
    async fn only_a_claude_model_of_the_plan_is_asked() {
        for (model, effort) in [("claude-fable-5-2", "high"), ("gpt-5", "high"), ("claude-opus-5-6", "--x"), ("--help", "low")] {
            assert!(answer(model, effort, "s", "p".to_owned(), Duration::from_secs(1)).await.unwrap_err().starts_with("this model"), "{model}");
        }
    }

    #[test]
    fn only_a_good_result_is_an_answer() {
        let ok = r#"{"type":"result","is_error":false,"result":" commit it \n","session_id":"s"}"#;
        let bad = r#"{"type":"result","is_error":true,"result":"limit reached","session_id":"s"}"#;
        assert_eq!(ended(ok), Some(Ok("commit it".to_owned())));
        // A failure ends the wait too, with its own words.
        assert_eq!(ended(bad), Some(Err("limit reached".to_owned())));
        assert_eq!(ended("noise"), None);
        assert_eq!(ended(""), None);
    }
}
