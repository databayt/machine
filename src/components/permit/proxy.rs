//! The MCP side: `Kun --mcp permit`, a stdio server with the one tool Claude Code calls before a step that needs a yes.
//! It decides nothing: the question goes to the app and only the app's yes comes back as `allow`.

use std::future::Future;

use rmcp::{
    ErrorData as McpError, RoleServer, ServerHandler, ServiceExt as _,
    model::{CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation, ListToolsResult, PaginatedRequestParams, ServerCapabilities, ServerConfig, Tool},
    service::RequestContext,
};
use serde_json::{Value, json};

use super::{
    config::{BUS_ENV, SERVER_NAME, TOOL, socket_path},
    rule::trimmed,
};
use crate::computer::{Content, Response};

/// What Claude Code reads: the step as it asked for it, or a refusal. Anything that is not a clear yes is a refusal.
pub(super) fn decision(response: &Response, input: &Value) -> Value {
    let said = response.content.iter().find_map(|c| if let Content::Text { text } = c { serde_json::from_str::<Value>(text).ok() } else { None }).unwrap_or_default();
    if response.ok && said["allow"] == true {
        return json!({ "behavior": "allow", "updatedInput": input });
    }
    let why = said["why"].as_str().map(str::to_owned).or_else(|| response.error.as_ref().map(|e| e.message.clone())).unwrap_or_else(|| "Kun did not answer".into());
    json!({ "behavior": "deny", "message": why })
}

struct Proxy;

impl ServerHandler for Proxy {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build()).with_server_info(Implementation::new(SERVER_NAME, env!("CARGO_PKG_VERSION")))
    }

    fn list_tools(&self, _request: Option<PaginatedRequestParams>, _context: RequestContext<RoleServer>) -> impl Future<Output = Result<ListToolsResult, McpError>> + Send + '_ {
        let schema = json!({ "type": "object", "properties": { "tool_name": { "type": "string" }, "input": { "type": "object" }, "tool_use_id": { "type": "string" } }, "required": ["tool_name", "input"] });
        let list = schema.as_object().cloned().map(|s| Tool::new(TOOL, "Asks the person in Kun whether a step may run. Claude Code calls it by itself.", s)).into_iter().collect();
        std::future::ready(Ok(ListToolsResult::with_all_items(list)))
    }

    async fn call_tool(&self, request: CallToolRequestParams, _context: RequestContext<RoleServer>) -> Result<CallToolResponse, McpError> {
        let args = request.arguments.map_or(Value::Null, Value::Object);
        let (input, cut) = trimmed(&args["input"]);
        let question = json!({ "tool_name": args["tool_name"], "input": input, "cut": cut });
        let token = std::env::var(BUS_ENV).unwrap_or_default();
        let response = match socket_path() {
            Some(path) => crate::secret::forward(&path, &token, &request.name, question).await,
            None => Response { ok: false, content: Vec::new(), error: None },
        };
        Ok(CallToolResult::success(vec![ContentBlock::text(decision(&response, &args["input"]).to_string())]).into())
    }
}

/// `Kun --mcp permit`: serves MCP on stdin and stdout until the client closes them. Nothing else may write to stdout.
pub fn run_stdio() -> ! {
    let code = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
        Ok(rt) => rt.block_on(async {
            match Proxy.serve(rmcp::transport::stdio()).await {
                Ok(service) => i32::from(service.waiting().await.is_err()),
                Err(e) => {
                    eprintln!("permit: could not start: {e}");
                    1
                }
            }
        }),
        Err(e) => {
            eprintln!("permit: no runtime: {e}");
            1
        }
    };
    // A pending read of stdin cannot be cancelled: leave without waiting for the runtime to wind down.
    std::process::exit(code)
}
