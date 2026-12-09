//! `task`: hand a self-contained job to a sub-agent with its own conversation, and get its final answer back.

use std::sync::Arc;

use serde_json::{Value, json};
use tokio::sync::mpsc;

use super::args::{req_str, tri};
use crate::agent::{
    model::Message,
    run::{Deps, Gate, RunConfig, Stop, run},
    tool::{Registry, Tool, ToolCtx, ToolOutput},
    wire::{BoxFut, Wire},
};

const SUB_TURNS: u32 = 30;

/// What a sub-agent needs from the run that starts it: the same model wire and the same gate.
#[derive(Clone)]
pub struct TaskEnv {
    pub wire: Arc<dyn Wire>,
    pub gate: Arc<dyn Gate>,
    pub model: String,
    pub window: u64,
    pub max_tokens: u32,
}

pub struct Task {
    env: TaskEnv,
    /// The tools a sub-agent may draw from: everything but `task`, so it cannot start more of itself.
    base: Registry,
}

impl Task {
    #[must_use]
    pub fn new(env: TaskEnv, base: Registry) -> Self {
        Self { env, base }
    }

    fn subset(&self, names: Option<&[String]>) -> Result<Registry, String> {
        let Some(names) = names else { return Ok(self.base.clone()) };
        let mut r = Registry::new();
        for n in names {
            match self.base.get(n) {
                Some(t) => r.add(t),
                None => return Err(format!("`{n}` is not a tool a sub-agent can use. Choose from: {}.", self.base.names().join(", "))),
            }
        }
        Ok(r)
    }
}

impl Tool for Task {
    fn name(&self) -> &'static str {
        "task"
    }

    fn description(&self) -> &'static str {
        "Give a separate job to a helper agent that starts with a blank conversation and the same tools (minus this one). \
Use it for a search or investigation that would flood your own context, or for independent jobs you can start together. \
The helper sees only the prompt you write, so say what you want, what to look at and what shape of answer to bring \
back; it cannot ask you anything. Its final message is returned. Pass tools to limit what it may use."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "description": {"type": "string", "description": "A few words naming the job."},
                "prompt": {"type": "string", "description": "The full brief for the helper."},
                "tools": {"type": "array", "items": {"type": "string"}, "description": "Names of the tools it may use. Defaults to all but task."}
            },
            "required": ["description", "prompt"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        false
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let title = tri!(req_str(&input, "description"));
            let prompt = tri!(req_str(&input, "prompt"));
            let names: Option<Vec<String>> = input.get("tools").and_then(Value::as_array).map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect());
            let tools = match self.subset(names.as_deref()) {
                Ok(r) => r,
                Err(why) => return ToolOutput::error(why),
            };
            let deps = Deps { wire: Arc::clone(&self.env.wire), tools, gate: Arc::clone(&self.env.gate) };
            let cfg = RunConfig {
                model: self.env.model.clone(),
                system: vec![format!(
                    "You are a helper agent doing one job for another agent: {title}. Use your tools to look things up instead of guessing, \
work in small steps, and finish with one message holding exactly what was asked for, with file paths where they matter. \
That message is all the other agent will see.\n\nWorking folder: {}",
                    ctx.cwd.display()
                )],
                max_turns: SUB_TURNS,
                max_tokens: self.env.max_tokens,
                window: self.env.window,
                cwd: ctx.cwd.clone(),
                asker: Arc::clone(&ctx.asker),
                env: Arc::clone(&ctx.env),
                ..RunConfig::default()
            };
            let (tx, _rx) = mpsc::unbounded_channel();
            let outcome = run(&deps, &cfg, vec![Message::user_text(prompt)], tx, ctx.cancel.clone()).await;
            let answer = outcome.messages.iter().rev().find(|m| m.role == crate::agent::model::Role::Assistant && !m.text().trim().is_empty()).map(Message::text).unwrap_or_default();
            match outcome.stop {
                Stop::Done if !answer.trim().is_empty() => ToolOutput::text(answer),
                Stop::Done => ToolOutput::error("The helper finished without saying anything."),
                Stop::Failed(why) => ToolOutput::error(format!("The helper failed: {why}")),
                other => {
                    let why = match other {
                        Stop::MaxTurns => "ran out of turns",
                        Stop::Budget => "ran out of its token budget",
                        _ => "was interrupted",
                    };
                    ToolOutput::error(format!("The helper {why} before it finished. What it had said last: {}", if answer.trim().is_empty() { "(nothing)" } else { answer.trim() }))
                }
            }
        })
    }
}
