//! The second planner: the person's own `ChatGPT` plan, through the Codex CLI's app server (JSON-RPC, one message a
//! line). One process and one thread for one request, opened ahead, fed one turn at a time. Locked down as freefall
//! does it: every tool feature off, no MCP server, a read-only sandbox, no approval ever given, a thread that is not
//! saved, and a `ChatGPT` login only. If Codex starts anything but its answer, or asks for anything, the turn ends with a
//! refusal. Codex calls the app server experimental, so Claude stays the default; the person chooses in Settings.

use std::process::Stdio;

use serde_json::{Value, json};
use tokio::{
    io::{AsyncBufReadExt as _, AsyncWriteExt as _, BufReader, Lines},
    process::{Child, ChildStdin, ChildStdout, Command},
    sync::mpsc::UnboundedSender,
    time::{Duration, timeout},
};

use super::brain::{Answer, Brain, Question};
use crate::driver::{DriverKind, command_for, find_driver, own_session_markers, run_path, search_dirs};

/// The longest silence before the turn is given up.
const QUIET: Duration = Duration::from_mins(1);
const ERROR_MAX: usize = 300;

/// Features that give the model a way to act or to reach out. All off.
const OFF: &[&str] = &[
    "apps", "browser_use", "browser_use_external", "browser_use_full_cdp_access", "computer_use", "plugins", "remote_plugin", "shell_tool", "unified_exec", "multi_agent", "image_generation", "hooks",
    "view_image", "in_app_browser", "in_app_local_automation", "goals", "sleep_tool", "skill_mcp_dependency_install", "tool_suggest", "workspace_dependencies", "worktrees", "shell_snapshot",
];

fn args() -> Vec<String> {
    let mut a = vec!["app-server".to_owned()];
    for f in OFF {
        a.extend(["--disable".to_owned(), (*f).to_owned()]);
    }
    for c in ["mcp_servers={}", "web_search=\"disabled\"", "sandbox_mode=\"read-only\"", "approval_policy=\"never\"", "forced_login_method=\"chatgpt\"", "project_doc_max_bytes=0", "model_reasoning_effort=\"low\""] {
        a.extend(["-c".to_owned(), c.to_owned()]);
    }
    a
}

/// Names that would send the request, or the bill, somewhere else.
fn stray(name: &str) -> bool {
    name.starts_with("OPENAI_") || name.starts_with("CODEX_API") || name == "AZURE_OPENAI_API_KEY"
}

/// The thread: the system prompt replaces Codex's own instructions.
fn thread(system: &str) -> Value {
    json!({ "ephemeral": true, "sandbox": "read-only", "approvalPolicy": "never", "baseInstructions": system, "cwd": std::env::temp_dir() })
}

fn input(q: &Question) -> Value {
    let mut items = vec![json!({ "type": "text", "text": q.text })];
    if let Some((data, mime)) = &q.picture {
        items.push(json!({ "type": "image", "url": format!("data:{mime};base64,{data}") }));
    }
    Value::Array(items)
}

#[derive(Debug, PartialEq, Eq)]
enum Piece {
    /// The answer to Kun's request with this id.
    Reply(u64, Result<Value, String>),
    Text(String),
    /// The turn's id, so it can be interrupted.
    Turn(String),
    End(Result<(), String>),
    /// Codex began something other than its answer, or asked for something: refused.
    Refused(String),
    /// Codex asked Kun a question with this id.
    Asked(Value, String),
    Other,
}

const ALLOWED: &[&str] = &["userMessage", "agentMessage", "reasoning", "plan", "contextCompaction"];

fn short(s: &str) -> String {
    s.chars().take(ERROR_MAX).collect()
}

/// One message of the app server.
fn read(line: &str) -> Piece {
    let Ok(v) = serde_json::from_str::<Value>(line) else { return Piece::Other };
    let method = v["method"].as_str();
    match (method, v.get("id")) {
        (Some(m), Some(id)) => return Piece::Asked(id.clone(), m.to_owned()),
        (None, Some(id)) => {
            let Some(id) = id.as_u64() else { return Piece::Other };
            return Piece::Reply(id, v.get("error").map_or_else(|| Ok(v["result"].clone()), |e| Err(short(e["message"].as_str().unwrap_or("Codex refused")))));
        }
        _ => {}
    }
    let p = &v["params"];
    match method {
        Some("item/agentMessage/delta") => p["delta"].as_str().map_or(Piece::Other, |t| Piece::Text(t.to_owned())),
        Some("turn/started") => p["turn"]["id"].as_str().map_or(Piece::Other, |t| Piece::Turn(t.to_owned())),
        Some("item/started") => match p["item"]["type"].as_str() {
            Some(t) if ALLOWED.contains(&t) => Piece::Other,
            t => Piece::Refused(format!("ChatGPT tried to use a tool ({}), which Kun does not allow", t.unwrap_or("unknown"))),
        },
        Some("turn/completed") => match p["turn"]["status"].as_str() {
            Some("completed") => Piece::End(Ok(())),
            _ => Piece::End(Err(short(p["turn"]["error"]["message"].as_str().unwrap_or("ChatGPT did not finish the answer")))),
        },
        _ => Piece::Other,
    }
}

pub(super) struct Codex {
    _child: Child,
    stdin: ChildStdin,
    out: Lines<BufReader<ChildStdout>>,
    thread: String,
    next: u64,
    /// A turn was cut short; what is still in the pipe belongs to it.
    broken: bool,
}

impl Codex {
    /// Starts the app server and opens the thread, which takes a few seconds: do it ahead.
    ///
    /// # Errors
    /// A sentence for the person: no Codex, not signed in to `ChatGPT`, or it would not start.
    pub(super) async fn start(system: &str) -> Result<Self, String> {
        let dirs = search_dirs();
        let found = find_driver(DriverKind::Codex, &dirs).ok_or("the Codex CLI is not installed on this computer")?;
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
            .args(args())
            .current_dir(std::env::temp_dir())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("Codex would not start: {e}"))?;
        let (stdin, stdout) = child.stdin.take().zip(child.stdout.take()).ok_or("Codex started without its pipes")?;
        let mut me = Self { _child: child, stdin, out: BufReader::new(stdout).lines(), thread: String::new(), next: 1, broken: false };
        me.call("initialize", json!({ "clientInfo": { "name": "kun", "version": env!("CARGO_PKG_VERSION") } })).await?;
        me.send(&json!({ "method": "initialized" })).await?;
        let opened = me.call("thread/start", thread(system)).await?;
        opened["thread"]["id"].as_str().ok_or("Codex opened no thread")?.clone_into(&mut me.thread);
        Ok(me)
    }

    async fn send(&mut self, v: &Value) -> Result<(), String> {
        let gone = |e: std::io::Error| format!("Codex stopped answering: {e}");
        let mut line = v.to_string();
        line.push('\n');
        self.stdin.write_all(line.as_bytes()).await.map_err(gone)?;
        self.stdin.flush().await.map_err(gone)
    }

    async fn line(&mut self) -> Result<Piece, String> {
        let line = timeout(QUIET, self.out.next_line()).await.map_err(|_| "ChatGPT took too long to answer".to_owned())?.map_err(|e| format!("Codex stopped answering: {e}"))?;
        Ok(read(&line.ok_or("Codex ended; it may need you to sign in again with `codex login`")?))
    }

    /// Sends a request and waits for its answer, refusing every question Codex asks meanwhile.
    async fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next;
        self.next += 1;
        self.send(&json!({ "id": id, "method": method, "params": params })).await?;
        loop {
            match self.line().await? {
                Piece::Reply(n, r) if n == id => return r.map_err(|e| if e.contains("login") || e.contains("auth") { format!("ChatGPT is not signed in: run `codex login` ({e})") } else { e }),
                Piece::Asked(qid, _) => self.refuse(qid).await?,
                _ => {}
            }
        }
    }

    async fn refuse(&mut self, id: Value) -> Result<(), String> {
        self.send(&json!({ "id": id, "error": { "code": -32000, "message": "Kun allows nothing here" } })).await
    }

    async fn turn(&mut self, q: &Question, out: &UnboundedSender<String>) -> Result<(), String> {
        let id = self.next;
        self.next += 1;
        self.send(&json!({ "id": id, "method": "turn/start", "params": { "threadId": self.thread, "input": input(q), "effort": "low" } })).await?;
        let mut turn = None;
        loop {
            match self.line().await? {
                Piece::Text(t) => {
                    let _ = out.send(t);
                }
                Piece::Turn(t) => turn = Some(t),
                Piece::Reply(n, Ok(r)) if n == id => turn = turn.or_else(|| r["turn"]["id"].as_str().map(str::to_owned)),
                Piece::Reply(n, Err(e)) if n == id => return Err(e),
                Piece::End(end) => return end,
                Piece::Asked(qid, what) => {
                    self.refuse(qid).await?;
                    return self.stop(turn, format!("ChatGPT asked for {what}, which Kun does not allow")).await;
                }
                Piece::Refused(why) => return self.stop(turn, why).await,
                Piece::Reply(..) | Piece::Other => {}
            }
        }
    }

    /// Interrupts the turn and gives up on it.
    async fn stop(&mut self, turn: Option<String>, why: String) -> Result<(), String> {
        self.broken = true;
        if let Some(t) = turn {
            let id = self.next;
            self.next += 1;
            let _ = self.send(&json!({ "id": id, "method": "turn/interrupt", "params": { "threadId": self.thread, "turnId": t } })).await;
        }
        Err(why)
    }
}

impl Brain for Codex {
    fn ask(&mut self, question: Question, out: UnboundedSender<String>) -> Answer<'_> {
        Box::pin(async move {
            if self.broken {
                return Err("ChatGPT's last turn was cut short; ask again".to_owned());
            }
            let done = self.turn(&question, &out).await;
            self.broken |= done.is_err();
            done
        })
    }
}

#[cfg(test)]
#[path = "brain_codex_test.rs"]
mod tests;
