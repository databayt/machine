//! Command hooks, from the same settings files as the rules. A hook is a shell command that gets one JSON object on
//! stdin; exit 0 lets the call go on (its stdout may say more), exit 2 blocks it and the stderr goes back to the
//! model, any other exit is logged and ignored. Written for Claude's settings format so kun's own guards
//! (`issue-gate.sh`) apply to native runs too.

use std::{collections::BTreeMap, path::PathBuf, process::Stdio, time::Duration};

use regex::Regex;
use serde_json::{Value, json};
use tokio::{io::AsyncWriteExt as _, process::Command};

use super::super::tool::ToolOutput;

const DEFAULT_TIMEOUT: Duration = Duration::from_mins(1);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HookEntry {
    matcher: Option<String>,
    command: String,
    timeout: Duration,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct HooksCfg {
    events: BTreeMap<String, Vec<HookEntry>>,
}

impl HooksCfg {
    /// Adds `hooks` of one settings file: `{Event: [{matcher?, hooks: [{type: "command", command, timeout?}]}]}`.
    pub fn merge(&mut self, v: &Value) {
        for (event, groups) in v.as_object().into_iter().flatten() {
            for g in groups.as_array().into_iter().flatten() {
                let matcher = g.get("matcher").and_then(Value::as_str).filter(|m| !m.is_empty() && *m != "*").map(str::to_owned);
                for h in g.get("hooks").and_then(Value::as_array).into_iter().flatten() {
                    if h.get("type").and_then(Value::as_str).is_some_and(|t| t != "command") {
                        continue;
                    }
                    let Some(command) = h.get("command").and_then(Value::as_str).filter(|c| !c.trim().is_empty()) else { continue };
                    let timeout = h.get("timeout").and_then(Value::as_f64).filter(|t| *t > 0.0).map_or(DEFAULT_TIMEOUT, Duration::from_secs_f64);
                    let e = HookEntry { matcher: matcher.clone(), command: command.to_owned(), timeout };
                    let list = self.events.entry(event.clone()).or_default();
                    if !list.contains(&e) {
                        list.push(e);
                    }
                }
            }
        }
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.events.is_empty()
    }
}

/// Our tool name in Claude's spelling: the matchers and the hook scripts are written for that.
#[must_use]
pub fn claude_name(tool: &str) -> String {
    match tool {
        "bash" => "Bash",
        "edit" => "Edit",
        "write" => "Write",
        "read" => "Read",
        "glob" => "Glob",
        "grep" => "Grep",
        "list" => "LS",
        "web_fetch" => "WebFetch",
        "web_search" => "WebSearch",
        "task" => "Task",
        "todo" => "TodoWrite",
        "skill" => "Skill",
        other if other.starts_with("mcp__") => return other.to_owned(),
        other => {
            return other.split('_').filter(|w| !w.is_empty()).map(|w| {
                let mut c = w.chars();
                c.next().map(|f| f.to_ascii_uppercase().to_string() + c.as_str()).unwrap_or_default()
            }).collect();
        }
    }
    .to_owned()
}

fn matches(matcher: Option<&str>, name: &str) -> bool {
    let Some(m) = matcher else { return true };
    Regex::new(&format!("^(?:{m})$")).map_or_else(|_| m == name, |r| r.is_match(name))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Perm {
    Allow,
    Ask,
}

/// What a `PreToolUse` round decided.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Pre {
    Proceed(Option<Perm>),
    Block(String),
}

#[derive(Debug, Default)]
struct Said {
    block: Option<String>,
    perm: Option<Perm>,
    context: Vec<String>,
}

pub struct HookCtx {
    pub session_id: String,
    pub transcript_path: String,
    pub cwd: PathBuf,
    /// `$SHELL` (the caller reads it; this module does not touch the environment).
    pub shell: String,
    /// Added to the environment of every hook command (the run's own variables).
    pub env: Vec<(String, String)>,
}

pub struct Hooks {
    cfg: HooksCfg,
    ctx: HookCtx,
}

enum Ran {
    Exit { code: i32, out: String, err: String },
    Failed(String),
}

async fn exec(shell: &str, command: &str, stdin: String, cwd: &std::path::Path, env: &[(String, String)], timeout: Duration) -> Ran {
    let mut c = Command::new(if shell.is_empty() { default_shell() } else { shell });
    c.arg(if cfg!(windows) && shell.is_empty() { "/C" } else { "-c" }).arg(command);
    c.envs(env.iter().map(|(k, v)| (k, v)));
    c.current_dir(cwd).env("CLAUDE_PROJECT_DIR", cwd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    #[cfg(windows)]
    c.creation_flags(0x0800_0000);
    let mut child = match c.spawn() {
        Ok(ch) => ch,
        Err(e) => return Ran::Failed(format!("cannot start the hook: {e}")),
    };
    let mut si = child.stdin.take();
    let feed = async move {
        if let Some(s) = si.as_mut() {
            let _ = s.write_all(stdin.as_bytes()).await; // a hook that never reads its stdin is fine
        }
        drop(si);
    };
    let both = async { tokio::join!(feed, child.wait_with_output()).1 };
    match tokio::time::timeout(timeout, both).await {
        Err(_) => Ran::Failed(format!("the hook did not finish within {} s", timeout.as_secs())),
        Ok(Err(e)) => Ran::Failed(e.to_string()),
        Ok(Ok(o)) => Ran::Exit { code: o.status.code().unwrap_or(-1), out: String::from_utf8_lossy(&o.stdout).into_owned(), err: String::from_utf8_lossy(&o.stderr).into_owned() },
    }
}

fn default_shell() -> &'static str {
    if cfg!(windows) { "cmd" } else { "/bin/sh" }
}

fn read(ran: Ran, hook: &str) -> Said {
    let mut said = Said::default();
    let (code, out, err) = match ran {
        Ran::Exit { code, out, err } => (code, out, err),
        Ran::Failed(why) => {
            tracing::warn!("hook `{hook}`: {why}");
            return said;
        }
    };
    match code {
        2 => {
            let why = if err.trim().is_empty() { out.trim() } else { err.trim() };
            said.block = Some(if why.is_empty() { "blocked by a hook".to_owned() } else { why.to_owned() });
        }
        0 => json_or_text(&out, &mut said),
        other => tracing::warn!("hook `{hook}` exited {other}: {}", err.trim()),
    }
    said
}

fn json_or_text(out: &str, said: &mut Said) {
    let t = out.trim();
    let Some(v) = t.starts_with('{').then(|| serde_json::from_str::<Value>(t).ok()).flatten() else {
        if !t.is_empty() {
            said.context.push(t.to_owned());
        }
        return;
    };
    let s = |p: &Value| p.as_str().filter(|x| !x.is_empty()).map(str::to_owned);
    let reason = s(&v["reason"]);
    match v["decision"].as_str() {
        Some("block" | "deny") => said.block = Some(reason.clone().unwrap_or_else(|| "blocked by a hook".into())),
        Some("approve" | "allow") => said.perm = Some(Perm::Allow),
        _ => {}
    }
    if v["continue"].as_bool() == Some(false) {
        said.block = Some(s(&v["stopReason"]).or(reason).unwrap_or_else(|| "a hook stopped the run".into()));
    }
    let h = &v["hookSpecificOutput"];
    match h["permissionDecision"].as_str() {
        Some("deny") => said.block = Some(s(&h["permissionDecisionReason"]).unwrap_or_else(|| "denied by a hook".into())),
        Some("allow") => said.perm = Some(Perm::Allow),
        Some("ask") => said.perm = said.perm.take().or(Some(Perm::Ask)),
        _ => {}
    }
    if let Some(c) = s(&h["additionalContext"]) {
        said.context.push(c);
    }
}

impl Hooks {
    #[must_use]
    pub fn new(cfg: HooksCfg, ctx: HookCtx) -> Self {
        Self { cfg, ctx }
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.cfg.is_empty()
    }

    /// Runs the hooks of `event` whose matcher fits `tool` (Claude's spelling), one after another, until one blocks.
    async fn fire(&self, event: &str, tool: Option<&str>, extra: Value) -> Said {
        let mut all = Said::default();
        for h in self.cfg.events.get(event).into_iter().flatten() {
            if tool.is_some_and(|t| !matches(h.matcher.as_deref(), t)) {
                continue;
            }
            let mut payload = json!({"session_id": self.ctx.session_id, "transcript_path": self.ctx.transcript_path, "cwd": self.ctx.cwd, "hook_event_name": event});
            if let (Some(t), Some(p)) = (tool, payload.as_object_mut()) {
                p.insert("tool_name".into(), t.into());
            }
            if let (Some(p), Some(e)) = (payload.as_object_mut(), extra.as_object()) {
                p.extend(e.clone());
            }
            let said = read(exec(&self.ctx.shell, &h.command, payload.to_string(), &self.ctx.cwd, &self.ctx.env, h.timeout).await, &h.command);
            all.context.extend(said.context);
            all.perm = match (all.perm.take(), said.perm) {
                (Some(Perm::Ask), _) | (_, Some(Perm::Ask)) => Some(Perm::Ask),
                (a, b) => a.or(b),
            };
            if said.block.is_some() {
                all.block = said.block;
                break;
            }
        }
        all
    }

    pub async fn pre_tool(&self, tool: &str, input: &Value) -> Pre {
        let said = self.fire("PreToolUse", Some(&claude_name(tool)), json!({"tool_input": claude_input(tool, input)})).await;
        said.block.map_or(Pre::Proceed(said.perm), Pre::Block)
    }

    /// What the model should also read after the tool ran (a hook's complaint or context), if anything.
    pub async fn post_tool(&self, tool: &str, input: &Value, out: &ToolOutput) -> Option<String> {
        let text: String = out.content.iter().filter_map(|c| if let super::super::model::ResultBlock::Text { text } = c { Some(text.as_str()) } else { None }).collect::<Vec<_>>().join("\n");
        let said = self.fire("PostToolUse", Some(&claude_name(tool)), json!({"tool_input": claude_input(tool, input), "tool_response": {"content": text, "is_error": out.is_error}})).await;
        let mut parts = said.context;
        parts.extend(said.block);
        (!parts.is_empty()).then(|| format!("[hook] {}", parts.join("\n")))
    }

    /// `Err(why)` blocks the prompt; `Ok(extra)` is context to put with it.
    ///
    /// # Errors
    /// A hook blocked the prompt; the text is its reason.
    pub async fn user_prompt(&self, prompt: &str) -> Result<Option<String>, String> {
        let said = self.fire("UserPromptSubmit", None, json!({"prompt": prompt})).await;
        said.block.map_or_else(|| Ok((!said.context.is_empty()).then(|| said.context.join("\n"))), Err)
    }

    pub async fn session_start(&self) -> Option<String> {
        let said = self.fire("SessionStart", None, json!({"source": "startup"})).await;
        (!said.context.is_empty()).then(|| said.context.join("\n"))
    }

    /// A reason a Stop hook gives for not stopping, if any. The caller decides what to do with it.
    pub async fn stop(&self) -> Option<String> {
        self.fire("Stop", None, json!({"stop_hook_active": false})).await.block
    }
}

/// The input as Claude's tools would carry it: our `path` also under `file_path`, which most hook scripts read.
fn claude_input(tool: &str, input: &Value) -> Value {
    let mut v = input.clone();
    if matches!(tool, "read" | "write" | "edit")
        && let Some(o) = v.as_object_mut()
        && !o.contains_key("file_path")
        && let Some(p) = o.get("path").cloned()
    {
        o.insert("file_path".into(), p);
    }
    v
}
