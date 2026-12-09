//! Puts a run together: settings and rules, the permission gate with its hooks, the MCP servers and the skill tool
//! joined to the tool set, and the system prompt. `Setup::new` comes first (the `task` tool wants the gate before
//! the registry exists); `finish` adds the rest to the registry.

use std::{path::PathBuf, sync::Arc};

use super::{
    mcp::{self, Mcp, McpStatus},
    policy::{
        Approver, HookCtx, Hooks, Mode, Permissions, PolicyGate, Settings,
        context::{self, Env},
        skills::{self, SkillTool},
    },
    tool::Registry,
};

pub struct Options {
    pub cwd: PathBuf,
    pub home: Option<PathBuf>,
    /// `--permission-mode`; the settings' `defaultMode` when absent, `default` when that is absent too.
    pub mode: Option<Mode>,
    /// `--mcp-config` files, on top of `<cwd>/.mcp.json`.
    pub mcp_files: Vec<PathBuf>,
    pub session_id: String,
    pub transcript_path: String,
    /// This run's own variables: read before the app's for `${VAR}` in MCP files and `$SHELL`, and added to the
    /// environment of hooks and MCP servers. The process environment is never written.
    pub env: Vec<(String, String)>,
}

pub struct Setup {
    opts: Options,
    pub gate: Arc<PolicyGate>,
}

/// What `finish` hands the run. Keep it alive for the length of the run: dropping it ends the MCP servers.
pub struct Ready {
    pub tools: Registry,
    pub system: Vec<String>,
    pub mcp: Vec<McpStatus>,
    _servers: Mcp,
}

impl Options {
    /// A variable as this run sees it: its own first, then the app's.
    fn lookup(&self, k: &str) -> Option<String> {
        self.env.iter().rev().find(|(n, _)| n == k).map(|(_, v)| v.clone()).or_else(|| std::env::var(k).ok())
    }
}

impl Setup {
    #[must_use]
    pub fn new(opts: Options, approver: Arc<dyn Approver>) -> Self {
        let settings = Settings::load(&opts.cwd, opts.home.as_deref());
        let mode = opts.mode.or(settings.mode).unwrap_or_default();
        let perms = Permissions::new(mode, settings.rules, opts.cwd.clone(), opts.home.clone());
        let ctx = HookCtx { session_id: opts.session_id.clone(), transcript_path: opts.transcript_path.clone(), cwd: opts.cwd.clone(), shell: opts.lookup("SHELL").unwrap_or_default(), env: opts.env.clone() };
        let gate = Arc::new(PolicyGate::new(perms, Hooks::new(settings.hooks, ctx), approver));
        Self { opts, gate }
    }

    /// Starts the MCP servers, adds their tools and `skill` to `tools`, runs the `SessionStart` hooks and builds the
    /// system blocks.
    pub async fn finish(&self, mut tools: Registry, model: &str) -> Ready {
        let o = &self.opts;
        let env = |k: &str| o.lookup(k);
        let (specs, mut status) = mcp::load(&o.mcp_files, &o.cwd, &env);
        let servers = mcp::connect_all(specs, &env, mcp::INIT_TIMEOUT).await;
        for t in &servers.tools {
            tools.add(Arc::clone(t));
        }
        status.extend(servers.status.iter().cloned());
        let found = skills::discover(&o.cwd, o.home.as_deref());
        let block = context::blocks(&Env { cwd: &o.cwd, home: o.home.as_deref(), model, os: std::env::consts::OS, today: &context::today() }, &found, &self.gate.hooks().session_start().await.into_iter().collect::<Vec<_>>());
        if !found.is_empty() {
            tools.add(Arc::new(SkillTool::new(found)));
        }
        self.gate.learn(&tools);
        Ready { tools, system: block, mcp: status, _servers: servers }
    }
}
