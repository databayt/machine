//! `bash`: one command line in the user's shell, with a time limit.

use std::{
    sync::{Arc, Mutex},
    time::Duration,
};

use serde_json::{Value, json};

use super::{
    args::{opt_bool, opt_str, opt_usize, req_str, tri},
    proc::{Capture, command, drain, kill_group, pump_all, spawn_background},
    state::locked,
};
use crate::agent::{
    run::cancelled,
    tool::{Tool, ToolCtx, ToolOutput},
    wire::BoxFut,
};

pub const DEFAULT_TIMEOUT_MS: u64 = 120_000;
pub const MAX_TIMEOUT_MS: u64 = 600_000;

pub struct Bash;

impl Tool for Bash {
    fn name(&self) -> &'static str {
        "bash"
    }

    fn description(&self) -> &'static str {
        "Run a command line in the user's shell, starting in the working folder. Output (stdout and stderr together) comes \
back with the exit code; very long output keeps its start and end. A command that runs past timeout_ms (2 minutes unless \
set, 10 at most) is killed along with everything it started. Set run_in_background for a server or a long job: you get an \
id back, then read new output with bash_output and stop it with kill_shell. Prefer read, glob and grep over cat, find and \
grep here."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "command": {"type": "string", "description": "The command line to run."},
                "timeout_ms": {"type": "integer", "minimum": 1, "maximum": MAX_TIMEOUT_MS, "description": "Longest it may run, in milliseconds. Defaults to 120000."},
                "description": {"type": "string", "description": "A few words saying what the command is for."},
                "run_in_background": {"type": "boolean", "description": "Start it and return at once with an id."}
            },
            "required": ["command"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        false
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let line = tri!(req_str(&input, "command"));
            if line.trim().is_empty() {
                return ToolOutput::error("`command` is empty.");
            }
            if opt_bool(&input, "run_in_background").unwrap_or(false) {
                return match spawn_background(line, &ctx.cwd, &ctx.env) {
                    Ok(shell) => {
                        let id = ctx.session.next_shell_id();
                        locked(&ctx.session.shells).insert(id.clone(), shell);
                        ToolOutput::text(format!("Started in the background as {id}. Read its output with bash_output, stop it with kill_shell."))
                    }
                    Err(e) => ToolOutput::error(format!("could not start the command: {e}")),
                };
            }
            let ms = opt_usize(&input, "timeout_ms").map_or(DEFAULT_TIMEOUT_MS, |n| (n as u64).clamp(1, MAX_TIMEOUT_MS));
            let _ = opt_str(&input, "description");
            foreground(ctx, line, Duration::from_millis(ms)).await
        })
    }
}

enum End {
    Exit(std::io::Result<std::process::ExitStatus>),
    Timeout,
    Cancel,
}

async fn foreground(ctx: &ToolCtx, line: &str, limit: Duration) -> ToolOutput {
    let mut child = match command(line, &ctx.cwd, &ctx.env).spawn() {
        Ok(c) => c,
        Err(e) => return ToolOutput::error(format!("could not start the command: {e}")),
    };
    let pid = child.id().unwrap_or(0);
    let out = Arc::new(Mutex::new(Capture::default()));
    let pumps = pump_all(&mut child, &out);
    let mut cancel = ctx.cancel.clone();
    let end = tokio::select! {
        r = child.wait() => End::Exit(r),
        () = tokio::time::sleep(limit) => End::Timeout,
        () = cancelled(&mut cancel) => End::Cancel,
    };
    let note = match end {
        End::Exit(Ok(status)) => match status.code() {
            Some(code) => (format!("[exit code: {code}]"), code != 0),
            None => ("[the command was stopped by a signal]".to_owned(), true),
        },
        End::Exit(Err(e)) => (format!("[could not wait for the command: {e}]"), true),
        End::Timeout | End::Cancel => {
            kill_group(pid).await;
            let _ = child.start_kill();
            let _ = child.wait().await;
            let why = if matches!(end, End::Timeout) { format!("timed out after {} ms", limit.as_millis()) } else { "interrupted".to_owned() };
            (format!("[{why}; the command and everything it started were killed]"), true)
        }
    };
    drain(pumps, Duration::from_millis(500)).await;
    let text = locked(&out).render();
    let body = if text.trim().is_empty() { "(no output)".to_owned() } else { text };
    let combined = format!("{}\n{}", body.trim_end(), note.0);
    if note.1 { ToolOutput::error(combined) } else { ToolOutput::text(combined) }
}
