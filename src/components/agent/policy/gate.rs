//! The gate the loop asks before every tool call: hooks first, then the rules and the mode, then (for an ask) the
//! approver. Precedence, strongest first: a hook block, a deny rule or plan mode, a hook allow, an ask, the mode.
//! A hook can therefore never open what a deny rule shuts.

use std::{collections::HashSet, sync::{Arc, RwLock}};

use serde_json::Value;

use super::{
    approver::{Approver, Ask},
    hooks::{Hooks, Perm, Pre},
    permissions::{Decision, Permissions},
};
use crate::agent::{
    run::{Gate, Verdict},
    tool::{Registry, ToolOutput},
    wire::BoxFut,
};

pub struct PolicyGate {
    perms: Permissions,
    hooks: Hooks,
    approver: Arc<dyn Approver>,
    /// The names of the tools that change nothing; filled from the registry once it is built.
    read_only: RwLock<HashSet<String>>,
}

impl PolicyGate {
    #[must_use]
    pub fn new(perms: Permissions, hooks: Hooks, approver: Arc<dyn Approver>) -> Self {
        Self { perms, hooks, approver, read_only: RwLock::new(HashSet::new()) }
    }

    /// Tells the gate which tools only look. Call it once the registry is complete.
    pub fn learn(&self, tools: &Registry) {
        let names: HashSet<String> = tools.names().into_iter().filter(|n| tools.get(n).is_some_and(|t| t.read_only())).collect();
        if let Ok(mut w) = self.read_only.write() {
            *w = names;
        }
    }

    fn is_read_only(&self, tool: &str) -> bool {
        self.read_only.read().is_ok_and(|r| r.contains(tool))
    }

    #[must_use]
    pub fn hooks(&self) -> &Hooks {
        &self.hooks
    }

    async fn decide(&self, tool: &str, input: &Value) -> Verdict {
        let hook = match self.hooks.pre_tool(tool, input).await {
            Pre::Block(why) => return Verdict::Deny(why),
            Pre::Proceed(p) => p,
        };
        let ro = self.is_read_only(tool);
        if let Some(why) = self.perms.deny_reason(tool, input, ro) {
            return Verdict::Deny(why);
        }
        if hook == Some(Perm::Allow) {
            return Verdict::Allow;
        }
        let decision = if hook == Some(Perm::Ask) { Decision::Ask("a hook asks first".to_owned()) } else { self.perms.decide(tool, input, ro) };
        match decision {
            Decision::Allow => Verdict::Allow,
            Decision::Deny(why) => Verdict::Deny(why),
            Decision::Ask(reason) => match self.approver.decide(Ask { tool: tool.to_owned(), input: input.clone(), reason }).await {
                Ok(()) => Verdict::Allow,
                Err(why) => Verdict::Deny(why),
            },
        }
    }
}

impl Gate for PolicyGate {
    fn check<'a>(&'a self, tool: &'a str, input: &'a Value) -> BoxFut<'a, Verdict> {
        Box::pin(self.decide(tool, input))
    }

    fn after<'a>(&'a self, tool: &'a str, input: &'a Value, out: &'a ToolOutput) -> BoxFut<'a, Option<String>> {
        Box::pin(self.hooks.post_tool(tool, input, out))
    }
}
