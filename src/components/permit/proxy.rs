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
    config::{AFTER_ENV, BUS_ENV, PLAN_TOOL, QUESTION_TOOL, READ_MAX, SERVER_NAME, SHOWN_MAX, TOOL, socket_path},
    rule::trimmed,
};
use crate::computer::{Content, Response};

/// What Claude Code reads: the step as it asked for it, or a refusal. Anything that is not a clear yes is a refusal.
/// `after`: the mode an accepted plan goes on in.
pub(super) fn decision(response: &Response, input: &Value, after: Option<&str>) -> Value {
    let said = response.content.iter().find_map(|c| if let Content::Text { text } = c { serde_json::from_str::<Value>(text).ok() } else { None }).unwrap_or_default();
    if response.ok && said["allow"] == true {
        let mut input = input.clone();
        if let (Some(fields), Value::Object(answers)) = (input.as_object_mut(), &said["answers"]) {
            fields.insert("answers".into(), Value::Object(answers.clone()));
        }
        let mut yes = json!({ "behavior": "allow", "updatedInput": input });
        // An accepted plan: the rest of the turn runs in the chat's own mode, else Claude Code asks about every step.
        if let Some(mode) = after.filter(|_| said["plan"] == true) {
            yes["updatedPermissions"] = json!([{ "type": "setMode", "mode": mode, "destination": "session" }]);
        }
        return yes;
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
        let read = matches!(args["tool_name"].as_str(), Some(QUESTION_TOOL | PLAN_TOOL));
        let (input, cut) = trimmed(&args["input"], if read { READ_MAX } else { SHOWN_MAX });
        let question = json!({ "tool_name": args["tool_name"], "input": input, "cut": cut });
        // Only a mode Kun itself can set: the variable unset reads as an empty or unexpanded text.
        let after = std::env::var(AFTER_ENV).ok().filter(|m| ["auto", "acceptEdits", "bypassPermissions", "manual"].contains(&m.as_str()));
        let token = std::env::var(BUS_ENV).unwrap_or_default();
        let response = match socket_path() {
            Some(path) => crate::secret::forward(&path, &token, &request.name, question).await,
            None => Response { ok: false, content: Vec::new(), error: None },
        };
        Ok(CallToolResult::success(vec![ContentBlock::text(decision(&response, &args["input"], after.as_deref()).to_string())]).into())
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
