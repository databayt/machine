//! The person's own signed-in Claude, as a process started ahead of the question so the first answer is quick, then fed one
//! turn at a time over stdin. It has no tools, no settings, no hooks, no MCP servers and saves no session: text in, text out.
//! The computer-use planner (`dive`) keeps one for a request; a dictation's cleanup (`voice/cleanup.rs`) uses one once.
//!
//! It bills nothing beyond the plan: every `ANTHROPIC_*` name of the environment is dropped, so a stray API key or a free
//! route's address cannot be picked up. That also keeps what is sent on the person's own Claude.

use std::process::Stdio;

use serde_json::{Value, json};
use tokio::{
    io::{AsyncBufReadExt as _, AsyncWriteExt as _, BufReader, Lines},
    process::{Child, ChildStdin, ChildStdout, Command},
    time::{Duration, timeout},
};

use super::{DriverKind, command_for, find_driver, own_session_markers, run_path, search_dirs};

/// The longest silence before the turn is given up.
const QUIET: Duration = Duration::from_secs(45);
/// The most characters of an error a person is shown.
const ERROR_MAX: usize = 300;

/// The argv. Not `plan` mode, where the model describes what it would do and does nothing.
fn args(model: &str, system: &str) -> Vec<String> {
    [
        "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--permission-mode", "default", "--model", model, "--effort", "low",
        "--no-session-persistence", "--strict-mcp-config", "--setting-sources", "", "--tools", "", "--system-prompt", system,
    ]
    .map(str::to_owned)
    .to_vec()
}

/// Names that would send the request, or the bill, somewhere else.
fn stray(name: &str) -> bool {
    name.starts_with("ANTHROPIC_") || name.starts_with("CLAUDE_CODE_USE_")
}

/// A picture as (base64, mime type).
pub type Picture = (String, String);

fn message(text: &str, picture: Option<&Picture>) -> String {
    let mut content = vec![json!({ "type": "text", "text": text })];
    if let Some((data, mime)) = picture {
        content.push(json!({ "type": "image", "source": { "type": "base64", "media_type": mime, "data": data } }));
    }
    let mut line = json!({ "type": "user", "message": { "role": "user", "content": content } }).to_string();
    line.push('\n');
    line
}

#[derive(Debug, PartialEq, Eq)]
enum Piece {
    Text(String),
    End(Result<(), String>),
    Other,
}

/// One line of the CLI's output.
fn read(line: &str) -> Piece {
    let Ok(v) = serde_json::from_str::<Value>(line) else { return Piece::Other };
    match v["type"].as_str() {
        Some("stream_event") if v["event"]["delta"]["type"] == "text_delta" => v["event"]["delta"]["text"].as_str().map_or(Piece::Other, |t| Piece::Text(t.to_owned())),
        Some("result") if v["is_error"] == false => Piece::End(Ok(())),
        Some("result") => Piece::End(Err(v["result"].as_str().unwrap_or("Claude gave an error").chars().take(ERROR_MAX).collect())),
        _ => Piece::Other,
    }
}

/// Why a turn gave nothing.
enum Fault {
    /// The process is gone or silent: another one may do.
    Gone(String),
    /// Claude said why, such as a used-up limit: another one would say the same.
    Said(String),
}

pub struct Warm {
    /// Held so that dropping this ends the process.
    _child: Child,
    model: String,
    system: String,
    /// It has answered, so it knows the talk so far and cannot be replaced.
    answered: bool,
    stdin: ChildStdin,
    out: Lines<BufReader<ChildStdout>>,
}

impl Warm {
    /// Starts the process. It waits for the first turn, which is then quick.
    ///
    /// # Errors
    /// A sentence for the person: no Claude on this computer, or it would not start.
    pub fn start(model: &str, system: &str) -> Result<Self, String> {
        let dirs = search_dirs();
        let found = find_driver(DriverKind::Claude, &dirs).ok_or("Claude Code is not installed on this computer")?;
        let (program, lead) = command_for(&found);
        let mut cmd = crate::quiet::hidden(Command::new(program));
        for key in own_session_markers() {
            cmd.env_remove(key);
        }
        for (key, _) in std::env::vars_os().filter(|(k, _)| k.to_str().is_some_and(stray)) {
            cmd.env_remove(key);
        }
        let mut child = cmd
            .env("PATH", run_path(&dirs))
            .args(&lead)
            .args(args(model, system))
            .current_dir(std::env::temp_dir())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("Claude would not start: {e}"))?;
        let (stdin, stdout) = child.stdin.take().zip(child.stdout.take()).ok_or("Claude started without its pipes")?;
        Ok(Self { _child: child, model: model.to_owned(), system: system.to_owned(), answered: false, stdin, out: BufReader::new(stdout).lines() })
    }

    async fn turn(&mut self, line: &str, on_text: &mut (dyn FnMut(String) + Send)) -> Result<(), Fault> {
        let gone = |e: std::io::Error| Fault::Gone(format!("Claude stopped answering: {e}"));
        self.stdin.write_all(line.as_bytes()).await.map_err(gone)?;
        self.stdin.flush().await.map_err(gone)?;
        loop {
            let line = timeout(QUIET, self.out.next_line()).await.map_err(|_| Fault::Gone("Claude took too long to answer".to_owned()))?.map_err(gone)?;
            match read(&line.ok_or_else(|| Fault::Gone("Claude ended before it answered; it may need you to sign in again".to_owned()))?) {
                Piece::Text(t) => {
                    self.answered = true;
                    on_text(t);
                }
                Piece::End(end) => return end.map_err(Fault::Said),
                Piece::Other => {}
            }
        }
    }

    /// One turn; `on_text` gets the answer as it is written. It returns at the answer's end, not the process's.
    ///
    /// # Errors
    /// What Claude said, or that it is gone.
    pub async fn ask(&mut self, text: &str, picture: Option<&Picture>, on_text: &mut (dyn FnMut(String) + Send)) -> Result<(), String> {
        let line = message(text, picture);
        let done = match self.turn(&line, on_text).await {
            // It was started ahead and may have died while it waited. Nothing was said yet, so nothing runs twice.
            Err(Fault::Gone(_)) if !self.answered => {
                *self = Self::start(&self.model.clone(), &self.system.clone())?;
                self.turn(&line, on_text).await
            }
            done => done,
        };
        done.map_err(|(Fault::Gone(why) | Fault::Said(why))| why)
    }
}

#[cfg(test)]
#[path = "warm_test.rs"]
mod tests;
