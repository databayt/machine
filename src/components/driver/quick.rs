//! One small question to Claude beside a chat: no tools, no settings or hooks, no MCP servers and no saved session, so it
//! costs a couple of thousand tokens and nothing of it shows in Sessions. The flags are fixed here; a [`super::Job`]
//! cannot ask for them.

use std::{process::Stdio, time::Duration};

use tokio::process::Command;

use super::{DriverKind, Event, command_for, find_driver, own_session_markers, parse_line, run_path, search_dirs};

/// The exact argv. `system` replaces Claude Code's own system prompt.
#[must_use]
pub fn args(model: &str, system: &str, prompt: &str) -> Vec<String> {
    [
        "-p", "--output-format", "stream-json", "--verbose", "--permission-mode", "plan", "--model", model, "--effort", "low",
        "--no-session-persistence", "--strict-mcp-config", "--setting-sources", "", "--tools", "", "--system-prompt", system, "--", prompt,
    ]
    .map(str::to_owned)
    .to_vec()
}

/// The answer in a finished run's output; `None` when it failed or said nothing.
#[must_use]
pub fn answer(stdout: &str) -> Option<String> {
    stdout.lines().flat_map(|l| parse_line(DriverKind::Claude, l)).find_map(|e| match e {
        Event::Done { ok: true, result: Some(r), .. } if !r.trim().is_empty() => Some(r.trim().to_owned()),
        _ => None,
    })
}

/// Asks, and gives up quietly: no Claude here, a failure and a timeout are all `None`. The process ends with the call.
pub async fn ask(model: &str, system: &str, prompt: &str, limit: Duration) -> Option<String> {
    let _busy = crate::health::busy();
    let dirs = search_dirs();
    let (program, lead) = command_for(&find_driver(DriverKind::Claude, &dirs)?);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    for key in own_session_markers() {
        cmd.env_remove(key);
    }
    cmd.env("PATH", run_path(&dirs))
        .args(&lead)
        .args(args(model, system, prompt))
        .current_dir(std::env::temp_dir())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    let out = tokio::time::timeout(limit, cmd.output()).await.ok()?.ok()?;
    answer(&String::from_utf8_lossy(&out.stdout))
}

#[cfg(test)]
mod tests {
    use super::{answer, args};

    #[test]
    fn the_small_question_has_no_tools_settings_or_session() {
        let a = args("haiku", "sys\nline", "-hi");
        for pair in [["--tools", ""], ["--setting-sources", ""], ["--model", "haiku"], ["--permission-mode", "plan"], ["--system-prompt", "sys\nline"]] {
            assert!(a.windows(2).any(|w| w == pair), "{pair:?}");
        }
        assert!(a.iter().any(|x| x == "--no-session-persistence") && a.iter().any(|x| x == "--strict-mcp-config"));
        // A prompt that starts with a dash is never read as a flag.
        assert_eq!(a[a.len() - 2..], ["--", "-hi"]);
    }

    #[test]
    fn only_a_good_result_is_an_answer() {
        let ok = r#"{"type":"result","is_error":false,"result":" commit it \n","session_id":"s"}"#;
        let bad = r#"{"type":"result","is_error":true,"result":"limit reached","session_id":"s"}"#;
        assert_eq!(answer(&format!("noise\n{ok}")).as_deref(), Some("commit it"));
        assert_eq!(answer(bad), None);
        assert_eq!(answer(""), None);
    }
}
