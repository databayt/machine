//! Maps the loop's events onto the chat UI's existing `driver::Event`. Nothing here is added to `driver/`.

use super::{mcp::McpStatus, model::Usage, run::RunEvent};
use crate::driver::{Event, tool_summary};

/// The driver events one run event stands for (often none).
#[must_use]
pub fn to_driver(ev: &RunEvent) -> Vec<Event> {
    match ev {
        // the driver's server list is names only: a server that failed reads `name (failed: why)`
        RunEvent::Init { model, tools, mcp } => {
            vec![Event::Init { model: Some(model.clone()), tools: tools.clone(), mcp: mcp.iter().map(McpStatus::label).collect() }]
        }
        RunEvent::Text(text) => vec![Event::Text { text: text.clone() }],
        RunEvent::ToolStart { name, input, .. } => vec![Event::Tool { name: name.clone(), summary: tool_summary(input) }],
        RunEvent::Usage(u) => vec![usage(u)],
        RunEvent::Thinking(_) | RunEvent::ToolEnd { .. } | RunEvent::Message(_) | RunEvent::Compacted(_) | RunEvent::Retry { .. } => Vec::new(),
    }
}

fn usage(u: &Usage) -> Event {
    Event::Usage { input_tokens: Some(u.input_tokens + u.cache_read_tokens + u.cache_write_tokens), output_tokens: Some(u.output_tokens), cost_usd: None, turns: None, ms: None }
}
