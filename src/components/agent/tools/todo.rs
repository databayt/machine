//! `todo_write`: the model's own checklist for the run.

use std::fmt::Write as _;

use serde_json::{Value, json};

use super::{
    args::tri,
    state::{Todo, TodoStatus, locked},
};
use crate::agent::{
    tool::{Tool, ToolCtx, ToolOutput},
    wire::BoxFut,
};

pub struct TodoWrite;

impl Tool for TodoWrite {
    fn name(&self) -> &'static str {
        "todo_write"
    }

    fn description(&self) -> &'static str {
        "Keep a checklist for a job with several steps. Each call sends the whole list, replacing the last one. Each item has \
content (what to do, as an instruction), a status (pending, in_progress or completed) and optionally activeForm (the same \
thing in the present tense, like \"Running the tests\"). Exactly one item may be in_progress at a time: mark it \
completed as soon as it is done, then start the next. Skip it for a single quick step."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "todos": {
                    "type": "array",
                    "description": "The full list, in order.",
                    "items": {
                        "type": "object",
                        "properties": {
                            "content": {"type": "string", "minLength": 1},
                            "status": {"type": "string", "enum": ["pending", "in_progress", "completed"]},
                            "activeForm": {"type": "string", "minLength": 1}
                        },
                        "required": ["content", "status"],
                        "additionalProperties": false
                    }
                }
            },
            "required": ["todos"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        false
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let Some(raw) = input.get("todos") else {
                return ToolOutput::error("`todos` is required and must be a list.");
            };
            let todos: Vec<Todo> = match serde_json::from_value(raw.clone()) {
                Ok(t) => t,
                Err(e) => return ToolOutput::error(format!("`todos` is not a list of {{content, status}} items: {e}")),
            };
            tri!(check(&todos));
            let text = render(&todos);
            *locked(&ctx.session.todos) = todos;
            ToolOutput::text(text)
        })
    }
}

fn check(todos: &[Todo]) -> Result<(), ToolOutput> {
    if let Some(i) = todos.iter().position(|t| t.content.trim().is_empty()) {
        return Err(ToolOutput::error(format!("Item {} has no content.", i + 1)));
    }
    let doing = todos.iter().filter(|t| t.status == TodoStatus::InProgress).count();
    if doing > 1 {
        return Err(ToolOutput::error(format!("{doing} items are in_progress; exactly one may be. Finish one, or mark the others pending.")));
    }
    Ok(())
}

/// A compact list: `[x]` done, `[~]` doing (its activeForm when it has one), `[ ]` to do.
#[must_use]
pub fn render(todos: &[Todo]) -> String {
    if todos.is_empty() {
        return "Todo list cleared.".into();
    }
    let done = todos.iter().filter(|t| t.status == TodoStatus::Completed).count();
    let mut out = format!("Todo list ({done}/{} done):\n", todos.len());
    for t in todos {
        let _ = match t.status {
            TodoStatus::Completed => writeln!(out, "[x] {}", t.content),
            TodoStatus::InProgress => writeln!(out, "[~] {}", t.active_form.as_deref().unwrap_or(&t.content)),
            TodoStatus::Pending => writeln!(out, "[ ] {}", t.content),
        };
    }
    out.trim_end().to_owned()
}
