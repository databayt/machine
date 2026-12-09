//! The tool contract and the registry a run draws its tools from.

use std::{collections::BTreeMap, path::PathBuf, sync::Arc};

use serde_json::Value;
use tokio::sync::watch;

use super::{
    model::{ResultBlock, ToolSpec},
    tools::state::SessionState,
    wire::BoxFut,
};

/// Whoever can answer a question the model puts to the person. The chat wires one in; headless runs have none.
pub trait Asker: Send + Sync {
    /// The person's answer, or why there is none.
    fn ask<'a>(&'a self, question: &'a str, options: &'a [String]) -> BoxFut<'a, Result<String, String>>;
}

/// The default asker: nobody is there.
pub struct NoAsker;

impl Asker for NoAsker {
    fn ask<'a>(&'a self, _question: &'a str, _options: &'a [String]) -> BoxFut<'a, Result<String, String>> {
        Box::pin(async { Err("no one to ask in headless mode".to_owned()) })
    }
}

/// Variables added to the environment of every process a run starts (a job's profile secrets, the run token),
/// on top of what the app itself inherited. Per run: the app runs several at once, so none of it is ever set on
/// the process.
pub type ChildEnv = Arc<Vec<(String, String)>>;

/// What a tool may know about the run it serves.
#[derive(Clone)]
pub struct ToolCtx {
    /// Relative paths in a tool's input resolve against this.
    pub cwd: PathBuf,
    /// Flips to `true` when the person stops the run; a long tool should watch it.
    pub cancel: watch::Receiver<bool>,
    /// What lives as long as the run: files read, the todo list, background shells.
    pub session: Arc<SessionState>,
    pub asker: Arc<dyn Asker>,
    /// Added to the environment of the processes a tool starts.
    pub env: ChildEnv,
}

impl ToolCtx {
    /// A context with fresh session state and nobody to ask.
    #[must_use]
    pub fn new(cwd: PathBuf, cancel: watch::Receiver<bool>) -> Self {
        Self { cwd, cancel, session: Arc::new(SessionState::default()), asker: Arc::new(NoAsker), env: ChildEnv::default() }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToolOutput {
    pub content: Vec<ResultBlock>,
    pub is_error: bool,
}

impl ToolOutput {
    #[must_use]
    pub fn text(text: impl Into<String>) -> Self {
        Self { content: vec![ResultBlock::Text { text: text.into() }], is_error: false }
    }

    #[must_use]
    pub fn error(text: impl Into<String>) -> Self {
        Self { content: vec![ResultBlock::Text { text: text.into() }], is_error: true }
    }
}

pub trait Tool: Send + Sync {
    fn name(&self) -> &str;
    fn description(&self) -> &str;
    /// JSON Schema of the input object.
    fn schema(&self) -> Value;
    /// A tool that changes nothing may run beside others.
    fn read_only(&self) -> bool;
    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput>;
}

#[derive(Default, Clone)]
pub struct Registry {
    tools: BTreeMap<String, Arc<dyn Tool>>,
}

impl Registry {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Adds a tool; a later one with the same name replaces the earlier.
    pub fn add(&mut self, tool: Arc<dyn Tool>) {
        self.tools.insert(tool.name().to_owned(), tool);
    }

    #[must_use]
    pub fn get(&self, name: &str) -> Option<Arc<dyn Tool>> {
        self.tools.get(name).cloned()
    }

    #[must_use]
    pub fn names(&self) -> Vec<String> {
        self.tools.keys().cloned().collect()
    }

    /// What the model is told, in a stable order (the prompt cache likes that).
    #[must_use]
    pub fn specs(&self) -> Vec<ToolSpec> {
        self.tools
            .values()
            .map(|t| ToolSpec { name: t.name().to_owned(), description: t.description().to_owned(), schema: t.schema() })
            .collect()
    }
}

/// `path` resolved against the run's folder; a leading `~` means the home folder.
#[must_use]
pub fn resolve(ctx: &ToolCtx, path: &str) -> PathBuf {
    let home = |rest: &str| dirs::home_dir().map(|h| if rest.is_empty() { h } else { h.join(rest) });
    let expanded = match path {
        "~" => home(""),
        _ => path.strip_prefix("~/").or_else(|| path.strip_prefix("~\\")).and_then(home),
    };
    let p = expanded.unwrap_or_else(|| PathBuf::from(path));
    if p.is_absolute() { p } else { ctx.cwd.join(p) }
}
