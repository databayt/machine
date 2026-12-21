//! A Claude run fed over its own pipe: Kun's servers and the message go in on stdin, "may I?" comes out as a
//! `control_request`, and the person's answer goes back in.
//!
//! The questions used to be an MCP tool and the servers a `--mcp-config` file. With either, Claude Code waits for every MCP
//! server on the computer before its first word, which cost up to 20 seconds in a large repo; over the pipe it waits for none.

use serde_json::{Value, json};
use tokio::{
    io::AsyncWriteExt as _,
    process::ChildStdin,
    sync::mpsc::{UnboundedSender, unbounded_channel},
    task::JoinHandle,
};

use super::{Job, config::STRICT_MCP};

fn value<'a>(job: &'a Job, flag: &str) -> Option<&'a str> {
    job.extra_args.as_chunks::<2>().0.iter().find(|p| p[0] == flag).map(|p| p[1].as_str())
}

/// The file of servers this run gets over its pipe. A strict run (a free route) keeps the flag: it has no others to wait for. Pure.
pub(super) fn servers_file(job: &Job) -> Option<&str> {
    value(job, MCP_FLAG).filter(|_| job.driver.claude_like() && value(job, STRICT_MCP).is_none())
}

/// The run is fed over its pipe. Pure.
pub(super) fn piped(job: &Job) -> bool {
    job.driver.claude_like() && (value(job, PROMPT_FLAG) == Some(PIPE) || servers_file(job).is_some())
}

/// The flag that names who answers a run's questions, and its value for "over the pipe".
pub(crate) const PROMPT_FLAG: &str = "--permission-prompt-tool";
pub(crate) const PIPE: &str = "stdio";
pub(super) const MCP_FLAG: &str = "--mcp-config";

/// The person's message, as Claude Code reads it on stdin. Pure.
fn message(prompt: &str) -> String {
    json!({ "type": "user", "message": { "role": "user", "content": prompt }, "parent_tool_use_id": null }).to_string()
}

/// The request that adds the servers of a config file's text, with the run's own token in place of its variable. Pure.
fn add_servers(config: &str, token: &str) -> Option<String> {
    let mut v: Value = serde_json::from_str(config).ok()?;
    let servers = v["mcpServers"].take();
    for env in servers.as_object()?.values().filter_map(|s| s["env"].as_object()) {
        // Only the token's variable may stand in a value.
        env.values().filter_map(Value::as_str).all(|e| !e.contains("${") || e == token_var()).then_some(())?;
    }
    let line = json!({ "type": "control_request", "request_id": "kun-servers", "request": { "subtype": "mcp_set_servers", "servers": servers } }).to_string();
    Some(line.replace(&token_var(), token))
}

fn token_var() -> String {
    format!("${{{}}}", crate::door::bus::BUS_ENV)
}

/// What Claude Code asks on this line: the request's id, the tool and its input. Pure.
fn question(line: &str) -> Option<(String, String, Value)> {
    // Every line of the run passes here: only the ones that name the type are parsed.
    if !line.contains("\"control_request\"") {
        return None;
    }
    let mut v: Value = serde_json::from_str(line).ok()?;
    if v["type"] != "control_request" || v["request"]["subtype"] != "can_use_tool" {
        return None;
    }
    let (id, tool) = (v["request_id"].as_str()?.to_owned(), v["request"]["tool_name"].as_str()?.to_owned());
    Some((id, tool, v["request"]["input"].take()))
}

/// Whether background work is running, when this line says so. Pure.
fn background(line: &str) -> Option<bool> {
    if !line.contains("\"background_tasks_changed\"") {
        return None;
    }
    let v: Value = serde_json::from_str(line).ok()?;
    (v["type"] == "system" && v["subtype"] == "background_tasks_changed").then(|| v["tasks"].as_array().is_none_or(|t| !t.is_empty()))
}

/// The answer to request `id`. Pure.
fn reply(id: &str, decision: &Value) -> String {
    json!({ "type": "control_response", "response": { "subtype": "success", "request_id": id, "response": decision } }).to_string()
}

/// The open stdin of one run. Dropping it closes the pipe, which is how Claude Code learns that nothing more comes.
pub(super) struct Pipe {
    lines: UnboundedSender<String>,
    writer: JoinHandle<()>,
    token: String,
    after: Option<String>,
    /// Work the turn left running: its report is a later turn of the same process.
    background: bool,
}

impl Pipe {
    /// Sends the run's servers, then the job's message. A file that cannot be read costs the run Kun's own tools, not the message.
    pub(super) fn open(mut stdin: ChildStdin, job: &Job) -> Self {
        let (lines, mut next) = unbounded_channel::<String>();
        let env = |name: &str| job.env.iter().find(|(k, _)| k == name).map(|(_, v)| v.clone());
        let token = env(crate::door::bus::BUS_ENV).unwrap_or_default();
        if let Some(file) = servers_file(job) {
            if let Some(line) = std::fs::read_to_string(file).ok().and_then(|text| add_servers(&text, &token)) {
                let _ = lines.send(line);
            } else {
                tracing::warn!("driver: could not read the run's servers");
            }
        }
        let _ = lines.send(message(&job.prompt));
        let writer = tokio::spawn(async move {
            while let Some(mut line) = next.recv().await {
                line.push('\n');
                if stdin.write_all(line.as_bytes()).await.is_err() || stdin.flush().await.is_err() {
                    return;
                }
            }
        });
        Self { lines, writer, token, after: env(crate::permit::AFTER_ENV), background: false }
    }

    /// The chat's next message, to a process that has answered the one before.
    pub(super) fn next(&self, prompt: &str) {
        let _ = self.lines.send(message(prompt));
    }

    pub(super) fn token(&self) -> &str {
        &self.token
    }

    pub(super) const fn has_background(&self) -> bool {
        self.background
    }

    /// Takes one line of output. True when it was a question: it is asked beside the run, which goes on reading.
    pub(super) fn take(&mut self, line: &str) -> bool {
        if let Some(running) = background(line) {
            self.background = running;
            return true;
        }
        let Some((id, tool, input)) = question(line) else { return false };
        let (lines, token, after) = (self.lines.clone(), self.token.clone(), self.after.clone());
        tokio::spawn(async move {
            let decision = crate::permit::decide(&token, &tool, &input, after.as_deref()).await;
            let _ = lines.send(reply(&id, &decision));
        });
        true
    }
}

impl Drop for Pipe {
    fn drop(&mut self) {
        self.writer.abort();
    }
}

#[cfg(test)]
#[path = "pipe_test.rs"]
mod tests;
