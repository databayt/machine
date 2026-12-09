//! `ask`: put a question to the person and wait for the answer.

use serde_json::{Value, json};

use super::args::{req_str, tri};
use crate::agent::{
    run::cancelled,
    tool::{Tool, ToolCtx, ToolOutput},
    wire::BoxFut,
};

pub struct Ask;

impl Tool for Ask {
    fn name(&self) -> &'static str {
        "ask"
    }

    fn description(&self) -> &'static str {
        "Ask the person a question when you cannot go on without their choice or a fact only they know. Give 2 to 4 short options \
when the answer is a pick between known things; leave options out for an open question. Do not ask what you can find out \
yourself with the other tools. In a headless run nobody can answer and this reports an error."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "question": {"type": "string", "description": "The question, in plain words."},
                "options": {"type": "array", "items": {"type": "string"}, "description": "Choices to offer."}
            },
            "required": ["question"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        false
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let question = tri!(req_str(&input, "question"));
            let options: Vec<String> = input.get("options").and_then(Value::as_array).map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect()).unwrap_or_default();
            let mut cancel = ctx.cancel.clone();
            let answer = tokio::select! {
                a = ctx.asker.ask(question, &options) => a,
                () = cancelled(&mut cancel) => Err("interrupted".to_owned()),
            };
            match answer {
                Ok(text) => ToolOutput::text(text),
                Err(why) => ToolOutput::error(why),
            }
        })
    }
}
