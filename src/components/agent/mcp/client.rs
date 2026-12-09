//! Starting servers and listing their tools. A server that cannot start is a failed status, not an error.

use std::{process::Stdio, sync::Arc, time::Duration};

use rmcp::{
    RoleClient, ServiceExt as _,
    transport::{IntoTransport, StreamableHttpClientTransport, TokioChildProcess, streamable_http_client::StreamableHttpClientTransportConfig},
};
use tokio::{io::AsyncBufReadExt as _, process::Command, task::JoinSet};

use super::{
    McpStatus,
    config::{Lookup, ServerSpec, Transport},
    tool::{McpTool, Service},
};
use crate::agent::tool::Tool;

/// How long a server gets to start and list its tools.
pub const INIT_TIMEOUT: Duration = Duration::from_secs(30);

/// Every server that came up: its tools, one status per configured server, and the live connections (they
/// end, and stdio children are killed, when this and the tools are dropped).
pub struct Mcp {
    pub tools: Vec<Arc<dyn Tool>>,
    pub status: Vec<McpStatus>,
    _services: Vec<Arc<Service>>,
}

/// The environment variable that tells the Kun app which run a child belongs to.
const BUS_ENV: &str = "KUN_BUS_RUN";

fn command(spec_cmd: &str, args: &[String], env: &[(String, String)], look: Lookup) -> Command {
    let mut c = Command::new(spec_cmd);
    c.args(args).kill_on_drop(true);
    #[cfg(windows)]
    c.creation_flags(0x0800_0000);
    if !env.iter().any(|(k, _)| k == "PATH") {
        // A Finder-launched app has a bare PATH; look where the installers put node, uv and the CLIs first.
        let dirs = crate::driver::search_dirs();
        let path = crate::driver::run_path(&dirs);
        if !path.is_empty() {
            c.env("PATH", path);
        }
    }
    for (k, v) in env {
        c.env(k, v);
    }
    if !env.iter().any(|(k, _)| k == BUS_ENV)
        && let Some(token) = look(BUS_ENV).filter(|t| !t.is_empty())
    {
        c.env(BUS_ENV, token);
    }
    c
}

/// Handshake over any transport, then list the tools. The deadline covers both.
pub(super) async fn attach<T, E, A>(name: &str, transport: T, deadline: Duration) -> Result<(Arc<Service>, Vec<Arc<dyn Tool>>), String>
where
    T: IntoTransport<RoleClient, E, A>,
    E: std::error::Error + Send + Sync + 'static,
{
    let go = async {
        let service = Arc::new(().serve(transport).await.map_err(|e| format!("could not start: {e}"))?);
        let listed = service.peer().list_all_tools().await.map_err(|e| format!("could not list tools: {e}"))?;
        let tools: Vec<Arc<dyn Tool>> = listed.iter().map(|t| Arc::new(McpTool::new(name, t, Arc::clone(&service))) as Arc<dyn Tool>).collect();
        Ok::<_, String>((service, tools))
    };
    tokio::time::timeout(deadline, go).await.unwrap_or_else(|_| Err(format!("no answer within {} s", deadline.as_secs())))
}

async fn connect_one(spec: ServerSpec, deadline: Duration, token: Option<String>) -> Result<(Arc<Service>, Vec<Arc<dyn Tool>>), String> {
    let look = move |k: &str| if k == BUS_ENV { token.clone() } else { None };
    match &spec.transport {
        Transport::Stdio { command: program, args, env } => {
            let (transport, stderr) = TokioChildProcess::builder(command(program, args, env, &look))
                .stderr(Stdio::piped())
                .spawn()
                .map_err(|e| format!("cannot run `{program}`: {e}"))?;
            if let Some(err) = stderr {
                let name = spec.name.clone();
                tokio::spawn(async move {
                    let mut lines = tokio::io::BufReader::new(err).lines();
                    while let Ok(Some(line)) = lines.next_line().await {
                        tracing::debug!(server = %name, "mcp stderr: {line}");
                    }
                });
            }
            attach(&spec.name, transport, deadline).await
        }
        Transport::Http { url, headers } => {
            let mut config = StreamableHttpClientTransportConfig::with_uri(url.as_str());
            let mut map = std::collections::HashMap::new();
            for (k, v) in headers {
                if let (Ok(k), Ok(v)) = (k.parse::<reqwest::header::HeaderName>(), v.parse::<reqwest::header::HeaderValue>()) {
                    map.insert(k, v);
                }
            }
            config = config.custom_headers(map);
            attach(&spec.name, StreamableHttpClientTransport::from_config(config), deadline).await
        }
    }
}

/// Starts every server at once (each under `deadline`) and gathers what came up. `look` is read for `KUN_BUS_RUN`,
/// which each child gets so the Kun app knows whose run the call belongs to.
pub async fn connect_all(specs: Vec<ServerSpec>, look: Lookup<'_>, deadline: Duration) -> Mcp {
    let token = look(BUS_ENV);
    let mut set = JoinSet::new();
    for (i, spec) in specs.into_iter().enumerate() {
        let token = token.clone();
        set.spawn(async move {
            let name = spec.name.clone();
            (i, name, connect_one(spec, deadline, token).await)
        });
    }
    let mut done = Vec::new();
    while let Some(r) = set.join_next().await {
        match r {
            Ok(x) => done.push(x),
            Err(e) => tracing::warn!("mcp: a connect task failed: {e}"),
        }
    }
    done.sort_by_key(|(i, ..)| *i);
    let (mut tools, mut status, mut services) = (Vec::new(), Vec::new(), Vec::new());
    for (_, name, r) in done {
        match r {
            Ok((service, t)) => {
                status.push(McpStatus { name, ok: true, detail: format!("{} tools", t.len()) });
                tools.extend(t);
                services.push(service);
            }
            Err(why) => {
                tracing::warn!("mcp: {name}: {why}");
                status.push(McpStatus::failed(name, why));
            }
        }
    }
    Mcp { tools, status, _services: services }
}
