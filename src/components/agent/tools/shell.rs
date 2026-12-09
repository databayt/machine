//! `bash_output` and `kill_shell`: the two ways back to a command started with `run_in_background`.

use std::{sync::Arc, time::Duration};

use serde_json::{Value, json};

use super::{
    args::{req_str, tri},
    proc::{Shell, Status},
    state::locked,
};
use crate::agent::{
    tool::{Tool, ToolCtx, ToolOutput},
    wire::BoxFut,
};

fn find(ctx: &ToolCtx, id: &str) -> Result<Arc<Shell>, ToolOutput> {
    let shells = locked(&ctx.session.shells);
    if let Some(s) = shells.get(id) {
        return Ok(Arc::clone(s));
    }
    let mut known: Vec<&String> = shells.keys().collect();
    known.sort();
    let list = if known.is_empty() { "none".to_owned() } else { known.iter().map(|k| k.as_str()).collect::<Vec<_>>().join(", ") };
    Err(ToolOutput::error(format!("There is no background command `{id}`. Known: {list}.")))
}

fn status_line(s: Status) -> String {
    match s {
        Status::Running => "status: still running".into(),
        Status::Exited(Some(c)) => format!("status: finished with exit code {c}"),
        Status::Exited(None) => "status: stopped by a signal".into(),
        Status::Killed => "status: killed".into(),
    }
}

pub struct BashOutput;

impl Tool for BashOutput {
    fn name(&self) -> &'static str {
        "bash_output"
    }

    fn description(&self) -> &'static str {
        "Read what a background command (started with bash's run_in_background) has printed since the last time you asked, and say whether it is still running."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {"id": {"type": "string", "description": "The id bash gave back, like shell_1."}},
            "required": ["id"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        true
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let shell = tri!(find(ctx, tri!(req_str(&input, "id"))));
            let status = *locked(&shell.status);
            let text = {
                let mut cursor = locked(&shell.cursor);
                let (t, e) = locked(&shell.out).since(*cursor);
                *cursor = e;
                t
            };
            let body = if text.trim().is_empty() { "(no new output)".to_owned() } else { text };
            ToolOutput::text(format!("{}\n{}", body.trim_end(), status_line(status)))
        })
    }
}

pub struct KillShell;

impl Tool for KillShell {
    fn name(&self) -> &'static str {
        "kill_shell"
    }

    fn description(&self) -> &'static str {
        "Stop a background command and everything it started."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {"id": {"type": "string", "description": "The id bash gave back, like shell_1."}},
            "required": ["id"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        false
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let id = tri!(req_str(&input, "id"));
            let shell = tri!(find(ctx, id));
            if *locked(&shell.status) != Status::Running {
                return ToolOutput::text(format!("{id} had already ended. {}", status_line(*locked(&shell.status))));
            }
            let _ = shell.kill.send(true);
            for _ in 0..40 {
                if *locked(&shell.status) != Status::Running {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(25)).await;
            }
            ToolOutput::text(format!("Stopped {id}. {}", status_line(*locked(&shell.status))))
        })
    }
}
