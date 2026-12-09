//! The MCP side: `Kun --mcp computer`, a stdio server named `kun-computer`. It holds no state and decides
//! nothing: the tool list is static, and every call goes over the local socket, with this run's token from
//! `KUN_BUS_RUN`, to the running app, which answers from its own record.

use std::{
    future::Future,
    path::{Path, PathBuf},
};

use rmcp::{
    ErrorData as McpError, RoleServer, ServerHandler, ServiceExt as _,
    model::{CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation, ListToolsResult, PaginatedRequestParams, ServerCapabilities, ServerConfig, Tool},
    service::RequestContext,
};
use serde_json::Value;
use tokio::io::{AsyncBufReadExt as _, AsyncReadExt as _, AsyncWriteExt as _, BufReader};

use super::{
    config::{BUS_ENV, MAX_LINE, SERVER_NAME, socket_path},
    protocol::{Content, ErrorCode, Fail, Request, Response},
    tools,
};

const NOT_RUNNING: &str = "Kun app is not running (or computer use is not started in it). Open Kun and try again.";

#[cfg(unix)]
async fn connect(path: &Path) -> std::io::Result<tokio::net::UnixStream> {
    tokio::net::UnixStream::connect(path).await
}

#[cfg(windows)]
async fn connect(path: &Path) -> std::io::Result<tokio::net::windows::named_pipe::NamedPipeClient> {
    tokio::net::windows::named_pipe::ClientOptions::new().open(path)
}

fn refused(code: ErrorCode, why: &str) -> Response {
    Response::failure(Vec::new(), Fail::new(code, why))
}

/// One call to the app: connect, send one line, read one line. The whole proxy, apart from the MCP wrapping.
pub async fn forward(socket: &Path, token: &str, tool: &str, args: Value) -> Response {
    let Ok(stream) = connect(socket).await else {
        return refused(ErrorCode::Failed, NOT_RUNNING);
    };
    let (read, mut write) = tokio::io::split(stream);
    let mut line = match serde_json::to_string(&Request { token: token.to_owned(), tool: tool.to_owned(), args }) {
        Ok(l) => l,
        Err(e) => return refused(ErrorCode::BadArgs, &format!("could not encode the call: {e}")),
    };
    line.push('\n');
    if write.write_all(line.as_bytes()).await.is_err() || write.flush().await.is_err() {
        return refused(ErrorCode::Failed, NOT_RUNNING);
    }
    let mut reply = String::new();
    let limit = u64::try_from(MAX_LINE).unwrap_or(u64::MAX).saturating_add(1);
    match BufReader::new(read).take(limit).read_line(&mut reply).await {
        Ok(n) if n > 0 => serde_json::from_str(&reply).unwrap_or_else(|e| refused(ErrorCode::Failed, &format!("Kun sent an answer that could not be read: {e}"))),
        _ => refused(ErrorCode::Failed, "Kun closed the connection without answering"),
    }
}

/// The MCP result of a response: its pieces, and for a refusal the code and sentence after them.
pub(super) fn to_result(r: Response) -> CallToolResult {
    let mut blocks: Vec<ContentBlock> = r
        .content
        .into_iter()
        .map(|c| match c {
            Content::Text { text } => ContentBlock::text(text),
            Content::Image { data, mime } => ContentBlock::image(data, mime),
        })
        .collect();
    match r.error {
        Some(e) if !r.ok => {
            let code = serde_json::to_value(e.code).ok().and_then(|v| v.as_str().map(str::to_owned)).unwrap_or_default();
            blocks.push(ContentBlock::text(format!("{code}: {}", e.message)));
            CallToolResult::error(blocks)
        }
        _ => CallToolResult::success(blocks),
    }
}

struct Proxy {
    socket: Option<PathBuf>,
}

impl ServerHandler for Proxy {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new(SERVER_NAME, env!("CARGO_PKG_VERSION")))
            .with_instructions("See and operate apps on this computer. Start with request_access; the person approves in the Kun app.")
    }

    fn list_tools(&self, _request: Option<PaginatedRequestParams>, _context: RequestContext<RoleServer>) -> impl Future<Output = Result<ListToolsResult, McpError>> + Send + '_ {
        let list = tools::all()
            .iter()
            .filter_map(|t| t.schema.as_object().cloned().map(|schema| Tool::new(t.name, t.description, schema)))
            .collect();
        std::future::ready(Ok(ListToolsResult::with_all_items(list)))
    }

    async fn call_tool(&self, request: CallToolRequestParams, _context: RequestContext<RoleServer>) -> Result<CallToolResponse, McpError> {
        let args = request.arguments.map_or(Value::Null, Value::Object);
        let token = std::env::var(BUS_ENV).unwrap_or_default();
        let response = match &self.socket {
            _ if token.is_empty() => refused(ErrorCode::UnknownCaller, "this tool only works in a run started from the Kun app"),
            Some(path) => forward(path, &token, &request.name, args).await,
            None => refused(ErrorCode::Failed, NOT_RUNNING),
        };
        Ok(to_result(response).into())
    }
}

/// `Kun --mcp computer`: serves MCP on stdin and stdout until the client closes them, then exits. Nothing
/// else may write to stdout; logging is not initialised on this path.
pub fn run_stdio() -> ! {
    let code = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
        Ok(rt) => rt.block_on(async {
            match (Proxy { socket: socket_path() }).serve(rmcp::transport::stdio()).await {
                Ok(service) => i32::from(service.waiting().await.is_err()),
                Err(e) => {
                    eprintln!("kun-computer: could not start: {e}");
                    1
                }
            }
        }),
        Err(e) => {
            eprintln!("kun-computer: no runtime: {e}");
            1
        }
    };
    // A pending read of stdin cannot be cancelled: leave without waiting for the runtime to wind down.
    std::process::exit(code)
}
