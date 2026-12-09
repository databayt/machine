//! mcp — the agent's MCP client, on `rmcp`. It reads the same Claude-style config files Kun already writes for
//! `--mcp-config` (plus `.mcp.json` in the folder), starts each server, and wraps every tool the server lists as
//! an agent [`Tool`](super::tool::Tool) named `mcp__<server>__<tool>`.
//!
//! ```text
//! config.rs  files + ${VAR} → ServerSpec     client.rs  spawn / connect, list tools (never fatal)
//! tool.rs    one McpTool per listed tool: call, map the answer into ToolOutput
//! ```
//!
//! A server that fails to start, answers late or breaks the handshake is reported in [`Mcp::status`] (and so in
//! the run's `Init` event); the run goes on without it.

mod client;
mod config;
mod tool;

pub use client::{INIT_TIMEOUT, Mcp, connect_all};
pub use config::{Lookup, ServerSpec, Transport, expand, load, parse};
pub use tool::{McpTool, tool_name};

/// How one configured server fared.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct McpStatus {
    pub name: String,
    pub ok: bool,
    /// Why it failed, or how many tools it gave.
    pub detail: String,
}

impl McpStatus {
    #[must_use]
    pub fn failed(name: impl Into<String>, detail: impl Into<String>) -> Self {
        Self { name: name.into(), ok: false, detail: detail.into() }
    }

    /// `name` when it connected, `name (failed: why)` when not: the one string the chat's server list can carry.
    #[must_use]
    pub fn label(&self) -> String {
        if self.ok { self.name.clone() } else { format!("{} (failed: {})", self.name, self.detail) }
    }
}

#[cfg(test)]
#[path = "config_test.rs"]
mod config_tests;
#[cfg(test)]
#[path = "client_test.rs"]
mod client_tests;
