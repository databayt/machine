//! One listed MCP tool as an agent tool.

use std::sync::Arc;

use rmcp::{
    RoleClient,
    model::{CallToolRequestParams, CallToolResult, ContentBlock, ResourceContents},
    service::RunningService,
};
use serde_json::{Value, json};

use super::super::{
    model::ResultBlock,
    tool::{Tool, ToolCtx, ToolOutput},
    wire::BoxFut,
};

pub(super) type Service = RunningService<RoleClient, ()>;

/// The longest name the model APIs accept.
const NAME_CAP: usize = 64;
const TEXT_CAP: usize = 100_000;

fn clean(s: &str) -> String {
    s.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '_' }).collect()
}

/// `mcp__<server>__<tool>`, each part cut to `[A-Za-z0-9_-]` (the model APIs refuse other characters) and the
/// whole to 64 characters.
#[must_use]
pub fn tool_name(server: &str, tool: &str) -> String {
    let mut n = format!("mcp__{}__{}", clean(server), clean(tool));
    n.truncate(NAME_CAP);
    n
}

pub struct McpTool {
    name: String,
    /// The name the server knows it by.
    remote: String,
    description: String,
    schema: Value,
    read_only: bool,
    service: Arc<Service>,
}

impl McpTool {
    pub(super) fn new(server: &str, t: &rmcp::model::Tool, service: Arc<Service>) -> Self {
        let remote = t.name.to_string();
        let mut description = t.description.as_deref().unwrap_or_default().to_owned();
        if description.is_empty() {
            description = t.title.clone().unwrap_or_else(|| format!("{remote} (from the {server} MCP server)"));
        }
        Self {
            name: tool_name(server, &remote),
            description,
            schema: Value::Object((*t.input_schema).clone()),
            read_only: t.annotations.as_ref().and_then(|a| a.read_only_hint).unwrap_or(false),
            remote,
            service,
        }
    }
}

fn capped(mut s: String) -> String {
    if s.chars().count() > TEXT_CAP {
        s = s.chars().take(TEXT_CAP).collect::<String>() + "\n[output cut]";
    }
    s
}

/// What a server answered, as the model reads it. Text and images pass through; an embedded text resource is
/// text; audio, binary blobs and links are named, not carried.
pub(super) fn map_result(r: &CallToolResult) -> ToolOutput {
    let mut content = Vec::new();
    for c in &r.content {
        match c {
            ContentBlock::Text(t) => content.push(ResultBlock::Text { text: capped(t.text.clone()) }),
            ContentBlock::Image(i) => content.push(ResultBlock::Image { media_type: i.mime_type.clone(), data: i.data.clone() }),
            ContentBlock::Resource(r) => content.push(ResultBlock::Text {
                text: match &r.resource {
                    ResourceContents::TextResourceContents { text, .. } => capped(text.clone()),
                    ResourceContents::BlobResourceContents { uri, mime_type, .. } => format!("[binary resource {uri} ({})]", mime_type.as_deref().unwrap_or("unknown type")),
                    _ => "[resource]".to_owned(),
                },
            }),
            ContentBlock::Audio(_) => content.push(ResultBlock::Text { text: "[audio output omitted]".into() }),
            ContentBlock::ResourceLink(l) => content.push(ResultBlock::Text { text: format!("[resource link {}]", l.uri) }),
            _ => {}
        }
    }
    if content.is_empty() {
        let text = r.structured_content.as_ref().map_or_else(|| "(the tool returned nothing)".to_owned(), |v| capped(v.to_string()));
        content.push(ResultBlock::Text { text });
    }
    ToolOutput { content, is_error: r.is_error.unwrap_or(false) }
}

impl Tool for McpTool {
    fn name(&self) -> &str {
        &self.name
    }

    fn description(&self) -> &str {
        &self.description
    }

    fn schema(&self) -> Value {
        if self.schema.get("type").is_some() { self.schema.clone() } else { json!({"type": "object", "properties": {}}) }
    }

    fn read_only(&self) -> bool {
        self.read_only
    }

    fn run<'a>(&'a self, _ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let mut params = CallToolRequestParams::new(self.remote.clone());
            params.arguments = input.as_object().cloned();
            match self.service.call_tool(params).await {
                Ok(r) => map_result(&r),
                Err(e) => ToolOutput::error(format!("the MCP server could not run {}: {e}", self.remote)),
            }
        })
    }
}
