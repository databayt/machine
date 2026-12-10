//! The turn loop: system + tools + messages → stream → collect the assistant turn → run its tools → append one
//! user message holding every result → repeat. One invariant is kept on every exit: each `tool_use` in the
//! transcript has exactly one `tool_result` in the user message right after it.

use std::{path::PathBuf, sync::Arc};

use serde_json::Value;
use tokio::{
    sync::{mpsc, watch},
    task::JoinHandle,
};

use super::{
    compact::compact,
    model::{Block, MALFORMED_KEY, Message, Request, ResultBlock, Usage},
    mcp::McpStatus,
    tool::{Asker, ChildEnv, NoAsker, Registry, Tool, ToolCtx, ToolOutput},
    tools::state::SessionState,
    wire::{BoxFut, Wire, WireError, WireEvent},
};

/// The answer of a [`Gate`] about one tool call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Verdict {
    Allow,
    Deny(String),
    /// A person must say yes. Until an approver is wired, the loop treats this as a refusal.
    Ask,
}

/// The hook point for permissions and hooks. Checked before every tool runs.
pub trait Gate: Send + Sync {
    fn check<'a>(&'a self, tool: &'a str, input: &'a Value) -> BoxFut<'a, Verdict>;
    /// `PostToolUse`: a tool that ran has answered. Text returned here is added to its result for the model.
    fn after<'a>(&'a self, _tool: &'a str, _input: &'a Value, _out: &'a ToolOutput) -> BoxFut<'a, Option<String>> {
        Box::pin(async { None })
    }
}

pub struct AllowAll;

impl Gate for AllowAll {
    fn check<'a>(&'a self, _tool: &'a str, _input: &'a Value) -> BoxFut<'a, Verdict> {
        Box::pin(async { Verdict::Allow })
    }
}

#[derive(Clone)]
pub struct RunConfig {
    pub model: String,
    pub system: Vec<String>,
    pub max_turns: u32,
    pub max_tokens: u32,
    /// Stop after this many tokens (input + output, summed over the run's calls).
    pub token_budget: u64,
    /// The model's context window; compaction starts at 80% of it.
    pub window: u64,
    /// How many of the latest assistant turns survive a compaction word for word.
    pub keep_turns: usize,
    pub cwd: PathBuf,
    pub asker: Arc<dyn Asker>, // who answers the `ask` tool; nobody by default
    pub mcp: Vec<McpStatus>, // how each configured MCP server fared; reported in `Init`
    pub env: ChildEnv,       // added to the environment of every process the tools start (empty: the app's own)
}

impl Default for RunConfig {
    fn default() -> Self {
        Self { model: String::new(), system: Vec::new(), max_turns: 30, max_tokens: 8192, token_budget: 2_000_000, window: 128_000, keep_turns: 4, cwd: PathBuf::from("."), asker: Arc::new(NoAsker), mcp: Vec::new(), env: ChildEnv::default() }
    }
}

#[derive(Clone)]
pub struct Deps {
    pub wire: Arc<dyn Wire>,
    pub tools: Registry,
    pub gate: Arc<dyn Gate>,
}

/// What a run tells its listener.
#[derive(Debug, Clone, PartialEq)]
pub enum RunEvent {
    Init { model: String, tools: Vec<String>, mcp: Vec<McpStatus> },
    Text(String),
    Thinking(String),
    ToolStart { id: String, name: String, input: Value },
    ToolEnd { id: String, name: String, is_error: bool, preview: String },
    /// A message was appended to the transcript.
    Message(Message),
    /// The transcript was replaced by this (shorter) one.
    Compacted(Vec<Message>),
    /// Tokens used so far in the run.
    Usage(Usage),
    Retry { attempt: u32, reason: String },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Stop {
    Done,
    MaxTurns,
    Budget,
    Cancelled,
    Failed(String),
}

#[derive(Debug, Clone)]
pub struct Outcome {
    pub messages: Vec<Message>,
    pub stop: Stop,
    pub usage: Usage,
    pub turns: u32,
}

type Events = mpsc::UnboundedSender<RunEvent>;

pub(super) async fn cancelled(rx: &mut watch::Receiver<bool>) {
    loop {
        if *rx.borrow_and_update() {
            return;
        }
        if rx.changed().await.is_err() {
            std::future::pending::<()>().await;
        }
    }
}

fn forward(e: WireEvent, ev: &Events) {
    let _ = ev.send(match e {
        WireEvent::Text(t) => RunEvent::Text(t),
        WireEvent::Thinking(t) => RunEvent::Thinking(t),
        WireEvent::Retry { attempt, reason, .. } => RunEvent::Retry { attempt, reason },
        WireEvent::ToolStart { .. } => return,
    });
}

enum CallErr {
    Cancelled,
    Wire(WireError),
}

async fn call(wire: &dyn Wire, req: &Request, ev: &Events, cancel: &mut watch::Receiver<bool>) -> Result<super::model::Response, CallErr> {
    let (wtx, mut wrx) = mpsc::channel(64);
    let fut = wire.stream(req, wtx);
    tokio::pin!(fut);
    loop {
        tokio::select! {
            r = &mut fut => {
                while let Ok(e) = wrx.try_recv() {
                    forward(e, ev);
                }
                return r.map_err(CallErr::Wire);
            }
            Some(e) = wrx.recv() => forward(e, ev),
            () = cancelled(cancel) => return Err(CallErr::Cancelled),
        }
    }
}

/// Runs the loop over `messages` (the last one is the new prompt).
pub async fn run(deps: &Deps, cfg: &RunConfig, mut messages: Vec<Message>, ev: Events, mut cancel: watch::Receiver<bool>) -> Outcome {
    let _busy = crate::health::busy(); // the idle update relaunch waits for the run
    let _ = ev.send(RunEvent::Init { model: cfg.model.clone(), tools: deps.tools.names(), mcp: cfg.mcp.clone() });
    let (mut usage, mut turns, mut context, session) = (Usage::default(), 0u32, 0u64, Arc::new(SessionState::default()));
    let stop = loop {
        if *cancel.borrow() {
            break Stop::Cancelled;
        }
        if turns >= cfg.max_turns {
            break Stop::MaxTurns;
        }
        if usage.input_tokens + usage.output_tokens > cfg.token_budget {
            break Stop::Budget;
        }
        if context * 10 > cfg.window * 8 {
            // A failed summary is not fatal: the run goes on with the full transcript.
            if let Ok(Some(next)) = compact(deps.wire.as_ref(), &cfg.model, cfg.max_tokens, &messages, cfg.keep_turns).await {
                messages = next;
                let _ = ev.send(RunEvent::Compacted(messages.clone()));
            }
        }
        turns += 1;
        let req = Request { model: cfg.model.clone(), system: cfg.system.clone(), tools: deps.tools.specs(), messages: messages.clone(), max_tokens: cfg.max_tokens };
        let resp = match call(deps.wire.as_ref(), &req, &ev, &mut cancel).await {
            Ok(r) => r,
            Err(CallErr::Cancelled) => break Stop::Cancelled,
            Err(CallErr::Wire(e)) => break Stop::Failed(e.to_string()),
        };
        usage.add(&resp.usage);
        context = resp.usage.context();
        let _ = ev.send(RunEvent::Usage(usage));
        let uses: Vec<(String, String, Value)> =
            resp.message.tool_uses().into_iter().map(|(i, n, v)| (i.to_owned(), n.to_owned(), v.clone())).collect();
        let _ = ev.send(RunEvent::Message(resp.message.clone()));
        messages.push(resp.message);
        if uses.is_empty() {
            break Stop::Done;
        }
        let ctx = ToolCtx { cwd: cfg.cwd.clone(), cancel: cancel.clone(), session: Arc::clone(&session), asker: Arc::clone(&cfg.asker), env: Arc::clone(&cfg.env) };
        let (results, was_cancelled) = run_tools(deps, &ctx, uses, &ev, &mut cancel).await;
        let msg = Message { role: super::model::Role::User, content: results };
        let _ = ev.send(RunEvent::Message(msg.clone()));
        messages.push(msg);
        if was_cancelled {
            break Stop::Cancelled;
        }
    };
    Outcome { messages, stop, usage, turns }
}

enum Plan {
    Now(ToolOutput),
    Run(Arc<dyn Tool>, Value),
}

async fn plan(deps: &Deps, name: &str, input: &Value) -> Plan {
    let Some(tool) = deps.tools.get(name) else {
        return Plan::Now(ToolOutput::error(format!("There is no tool named `{name}`. Available tools: {}.", deps.tools.names().join(", "))));
    };
    if let Some(raw) = input.get(MALFORMED_KEY) {
        let raw = raw.as_str().unwrap_or_default();
        return Plan::Now(ToolOutput::error(format!(
            "The arguments for `{name}` were not valid JSON ({}). Call it again with one complete JSON object.",
            super::compact::preview(&Value::String(raw.to_owned()))
        )));
    }
    match deps.gate.check(name, input).await {
        Verdict::Allow => Plan::Run(tool, input.clone()),
        Verdict::Deny(why) => Plan::Now(ToolOutput::error(format!("Not allowed: {why}"))),
        Verdict::Ask => Plan::Now(ToolOutput::error("This call needs the person's approval, and no approver is available.")),
    }
}

fn spawn(tool: Arc<dyn Tool>, ctx: &ToolCtx, input: Value) -> JoinHandle<ToolOutput> {
    let ctx = ctx.clone();
    tokio::spawn(async move { tool.run(&ctx, input).await })
}

fn joined(r: Result<ToolOutput, tokio::task::JoinError>) -> ToolOutput {
    r.unwrap_or_else(|e| ToolOutput::error(format!("The tool crashed: {e}")))
}

async fn finish(mut h: JoinHandle<ToolOutput>, cancel: &mut watch::Receiver<bool>, flag: &mut bool) -> ToolOutput {
    if *flag {
        if h.is_finished() {
            return joined(h.await);
        }
        h.abort();
        return ToolOutput::error("interrupted");
    }
    tokio::select! {
        r = &mut h => joined(r),
        () = cancelled(cancel) => {
            *flag = true;
            h.abort();
            ToolOutput::error("interrupted")
        }
    }
}

/// Runs a turn's tool calls: all at once when every one that will run is read-only, else one by one in order.
/// Returns one `tool_result` per call, in the model's order, and whether the run was cancelled meanwhile.
async fn run_tools(deps: &Deps, ctx: &ToolCtx, uses: Vec<(String, String, Value)>, ev: &Events, cancel: &mut watch::Receiver<bool>) -> (Vec<Block>, bool) {
    let mut plans = Vec::new();
    for (id, name, input) in &uses {
        let _ = ev.send(RunEvent::ToolStart { id: id.clone(), name: name.clone(), input: input.clone() });
        plans.push(plan(deps, name, input).await);
    }
    let parallel = plans.iter().all(|p| matches!(p, Plan::Now(_)) || matches!(p, Plan::Run(t, _) if t.read_only()));
    let mut flag = false;
    let mut results = Vec::new();
    let mut pending: Vec<Option<JoinHandle<ToolOutput>>> = Vec::new();
    if parallel {
        for p in &mut plans {
            pending.push(match p {
                Plan::Run(t, input) => Some(spawn(Arc::clone(t), ctx, std::mem::take(input))),
                Plan::Now(_) => None,
            });
        }
    }
    for (i, ((id, name, input), p)) in uses.iter().zip(plans).enumerate() {
        let ran = matches!(p, Plan::Run(..));
        let mut out = match p {
            Plan::Now(o) => o,
            Plan::Run(t, input) => match pending.get_mut(i).and_then(Option::take) {
                Some(h) => finish(h, cancel, &mut flag).await,
                None if flag || *cancel.borrow() => {
                    flag = true;
                    ToolOutput::error("interrupted")
                }
                None => finish(spawn(t, ctx, input), cancel, &mut flag).await,
            },
        };
        if ran && !flag && let Some(extra) = deps.gate.after(name, input, &out).await {
            out.content.push(ResultBlock::Text { text: extra });
        }
        let text: String = out.content.iter().filter_map(|c| if let ResultBlock::Text { text } = c { Some(text.as_str()) } else { None }).collect::<Vec<_>>().join("\n");
        let _ = ev.send(RunEvent::ToolEnd { id: id.clone(), name: name.clone(), is_error: out.is_error, preview: text.chars().take(200).collect() });
        results.push(Block::ToolResult { tool_use_id: id.clone(), content: out.content, is_error: out.is_error });
    }
    (results, flag)
}
