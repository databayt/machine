use std::{sync::Arc, time::Duration};

use rmcp::{
    ErrorData as McpError, RoleServer, ServerHandler, ServiceExt as _,
    model::{CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation, ListToolsResult, PaginatedRequestParams, ServerCapabilities, ServerConfig, Tool as McpToolDef, ToolAnnotations},
    service::RequestContext,
};
use serde_json::{Value, json};
use tokio::sync::watch;

use super::{client::attach, *};
use crate::agent::{
    model::ResultBlock,
    tool::{Tool, ToolCtx},
};

struct Echo;

impl ServerHandler for Echo {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build()).with_server_info(Implementation::new("echo", "0"))
    }

    fn list_tools(&self, _r: Option<PaginatedRequestParams>, _c: RequestContext<RoleServer>) -> impl std::future::Future<Output = Result<ListToolsResult, McpError>> + Send + '_ {
        let schema = |v: Value| v.as_object().cloned().unwrap();
        let tools = vec![
            McpToolDef::new("echo", "Say it back", schema(json!({"type": "object", "properties": {"text": {"type": "string"}}}))).with_annotations(ToolAnnotations::new().read_only(true)),
            McpToolDef::new("mutate", "Changes things", schema(json!({"type": "object"}))),
            McpToolDef::new("pic", "A picture", schema(json!({"type": "object"}))),
            McpToolDef::new("doc", "A resource", schema(json!({"type": "object"}))),
            McpToolDef::new("boom", "Fails", schema(json!({"type": "object"}))),
        ];
        std::future::ready(Ok(ListToolsResult::with_all_items(tools)))
    }

    #[allow(clippy::unused_async_trait_impl)]
    async fn call_tool(&self, r: CallToolRequestParams, _c: RequestContext<RoleServer>) -> Result<CallToolResponse, McpError> {
        let args = r.arguments.unwrap_or_default();
        let result = match r.name.as_ref() {
            "echo" => CallToolResult::success(vec![ContentBlock::text(format!("echo: {}", args.get("text").and_then(Value::as_str).unwrap_or("")))]),
            "pic" => CallToolResult::success(vec![ContentBlock::text("here"), ContentBlock::image("QUJD", "image/png")]),
            "doc" => CallToolResult::success(vec![ContentBlock::embedded_text("file:///a.txt", "inside")]),
            "boom" => CallToolResult::error(vec![ContentBlock::text("it broke")]),
            _ => CallToolResult::success(vec![]),
        };
        Ok(result.into())
    }
}

fn ctx() -> ToolCtx {
    ToolCtx::new(".".into(), watch::channel(false).1)
}

async fn echo_tools() -> (Vec<Arc<dyn Tool>>, tokio::task::JoinHandle<()>) {
    let (a, b) = tokio::io::duplex(1 << 16);
    let server = tokio::spawn(async move {
        if let Ok(s) = Echo.serve(a).await {
            let _ = s.waiting().await;
        }
    });
    let (_service, tools) = attach("echo srv", b, Duration::from_secs(10)).await.unwrap();
    // keep the service alive through the tools' own Arc
    (tools, server)
}

fn find(tools: &[Arc<dyn Tool>], name: &str) -> Arc<dyn Tool> {
    tools.iter().find(|t| t.name() == name).cloned().unwrap_or_else(|| panic!("no tool {name}"))
}

#[tokio::test]
async fn lists_and_names_tools() {
    let (tools, _s) = echo_tools().await;
    let mut names: Vec<&str> = tools.iter().map(|t| t.name()).collect();
    names.sort_unstable();
    assert_eq!(names, ["mcp__echo_srv__boom", "mcp__echo_srv__doc", "mcp__echo_srv__echo", "mcp__echo_srv__mutate", "mcp__echo_srv__pic"]);
    assert!(find(&tools, "mcp__echo_srv__echo").read_only(), "readOnlyHint carries over");
    assert!(!find(&tools, "mcp__echo_srv__mutate").read_only(), "no hint means mutating");
    assert_eq!(find(&tools, "mcp__echo_srv__echo").schema()["type"], "object");
}

#[tokio::test]
async fn calls_map_text_image_resource_and_errors() {
    let (tools, _s) = echo_tools().await;
    let out = find(&tools, "mcp__echo_srv__echo").run(&ctx(), json!({"text": "hi"})).await;
    assert!(!out.is_error);
    assert_eq!(out.content, vec![ResultBlock::Text { text: "echo: hi".into() }]);
    let out = find(&tools, "mcp__echo_srv__pic").run(&ctx(), json!({})).await;
    assert_eq!(out.content, vec![ResultBlock::Text { text: "here".into() }, ResultBlock::Image { media_type: "image/png".into(), data: "QUJD".into() }]);
    let out = find(&tools, "mcp__echo_srv__doc").run(&ctx(), json!({})).await;
    assert_eq!(out.content, vec![ResultBlock::Text { text: "inside".into() }]);
    let out = find(&tools, "mcp__echo_srv__boom").run(&ctx(), json!({})).await;
    assert!(out.is_error);
    assert_eq!(out.content, vec![ResultBlock::Text { text: "it broke".into() }]);
    let out = find(&tools, "mcp__echo_srv__mutate").run(&ctx(), Value::Null).await;
    assert!(!out.is_error);
    assert_eq!(out.content, vec![ResultBlock::Text { text: "(the tool returned nothing)".into() }]);
}

#[tokio::test]
async fn a_failed_server_is_reported_not_fatal() {
    let specs = vec![
        ServerSpec { name: "ghost".into(), transport: Transport::Stdio { command: "/nonexistent/kun-mcp-server".into(), args: vec![], env: vec![] } },
        ServerSpec { name: "mute".into(), transport: Transport::Stdio { command: "sleep".into(), args: vec!["30".into()], env: vec![] } },
    ];
    let started = std::time::Instant::now();
    let mcp = connect_all(specs, &|_| None, Duration::from_millis(400)).await;
    assert!(started.elapsed() < Duration::from_secs(10));
    assert!(mcp.tools.is_empty());
    assert_eq!(mcp.status.len(), 2);
    assert!(mcp.status.iter().all(|s| !s.ok));
    assert!(mcp.status[0].detail.contains("cannot run"), "{:?}", mcp.status[0]);
    assert!(mcp.status[1].detail.contains("no answer"), "{:?}", mcp.status[1]);
    assert_eq!(mcp.status[0].name, "ghost", "status keeps the config order");
}

/// The real stdio path, against the computer-use server this same binary offers.
#[tokio::test]
async fn kun_computer_lists_over_stdio() {
    let Some(exe) = ["debug", "release"].iter().map(|p| std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target").join(p).join("machine")).find(|p| p.is_file()) else {
        eprintln!("skipped: target/*/machine is not built");
        return;
    };
    let specs = vec![ServerSpec { name: "kun-computer".into(), transport: Transport::Stdio { command: exe.display().to_string(), args: vec!["--mcp".into(), "computer".into()], env: vec![] } }];
    let mcp = connect_all(specs, &|_| None, Duration::from_secs(20)).await;
    assert!(mcp.status[0].ok, "{:?}", mcp.status);
    assert!(mcp.tools.iter().any(|t| t.name() == "mcp__kun-computer__request_access"), "{:?}", mcp.tools.iter().map(|t| t.name().to_owned()).collect::<Vec<_>>());
}
