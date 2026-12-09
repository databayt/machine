//! `machine --agent …` and `machine --agent-tap …`: the headless entries, called from `main.rs`.

use std::{path::PathBuf, sync::Arc};

use tokio::sync::{mpsc, watch};

use super::{
    model::Message,
    route::{Route, resolve},
    policy::{Headless, Mode},
    run::{Deps, Gate, RunConfig, RunEvent, Stop, run},
    session::{self, Session},
    setup::{Options, Setup},
    tools,
};

/// Runs a headless agent command when `args` (without the program name) asks for one. `Some(code)` is the exit code.
#[must_use]
pub fn main(args: &[String]) -> Option<i32> {
    match args.first().map(String::as_str) {
        Some("--agent") => Some(agent_main(&args[1..])),
        #[cfg(feature = "agent-tap")]
        Some("--agent-tap") => Some(tap_main(&args[1..])),
        _ => None,
    }
}

#[cfg(feature = "agent-tap")]
fn tap_main(args: &[String]) -> i32 {
    use super::tap::{TapConfig, serve};
    let (Some(port), Some(upstream)) = (args.first().and_then(|p| p.parse().ok()), args.get(1)) else {
        eprintln!("usage: machine --agent-tap <port> <upstream> [--out DIR] [--max N]");
        return 2;
    };
    let flag = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1));
    let cfg = TapConfig {
        port,
        upstream: upstream.clone(),
        out_dir: flag("--out").map_or_else(|| "src/components/agent/fixtures/tap".into(), Into::into),
        upstream_key: std::env::var("AGENT_TAP_UPSTREAM_KEY").ok().filter(|k| !k.is_empty()),
        max_records: flag("--max").and_then(|n| n.parse().ok()).unwrap_or(3),
    };
    let swaps: Vec<(String, String)> = std::env::var("AGENT_TAP_SWAPS")
        .unwrap_or_default()
        .split(',')
        .filter_map(|p| p.split_once('='))
        .map(|(a, b)| (a.to_owned(), b.to_owned()))
        .collect();
    let rt = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
        Ok(rt) => rt,
        Err(e) => {
            eprintln!("agent-tap: {e}");
            return 1;
        }
    };
    match rt.block_on(serve(cfg, swaps)) {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("agent-tap: {e}");
            1
        }
    }
}

const HELP: &str = "usage: machine --agent \"<prompt>\" [--route omniroute|fcc|local] [--cwd DIR] [--model ID] [--session ID] [--max-turns N] [--permission-mode plan|default|accept_edits|auto] [--mcp-config FILE]...";

fn agent_main(args: &[String]) -> i32 {
    let Some(prompt) = args.first().filter(|p| !p.starts_with("--")) else {
        eprintln!("{HELP}");
        return 2;
    };
    let flag = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
    let Some(route) = Route::parse(&flag("--route").unwrap_or_else(|| "omniroute".into())) else {
        eprintln!("{HELP}");
        return 2;
    };
    let mcp_files = args.windows(2).filter(|w| w[0] == "--mcp-config").map(|w| PathBuf::from(&w[1])).collect();
    let Some(mode) = flag("--permission-mode").map_or(Some(None), |m| Mode::parse(&m).map(Some)) else {
        eprintln!("{HELP}");
        return 2;
    };
    let opts = Opts {
        mode,
        mcp_files,
        prompt: prompt.clone(),
        route,
        cwd: flag("--cwd").map_or_else(|| std::env::current_dir().unwrap_or_default(), PathBuf::from),
        model: flag("--model"),
        session: flag("--session"),
        max_turns: flag("--max-turns").and_then(|n| n.parse().ok()).unwrap_or(30),
    };
    let rt = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
        Ok(rt) => rt,
        Err(e) => {
            eprintln!("agent: {e}");
            return 1;
        }
    };
    match rt.block_on(headless(opts)) {
        Ok(true) => 0,
        Ok(false) => 1,
        Err(e) => {
            eprintln!("agent: {e}");
            1
        }
    }
}

struct Opts {
    mode: Option<Mode>,
    mcp_files: Vec<PathBuf>,
    prompt: String,
    route: Route,
    cwd: PathBuf,
    model: Option<String>,
    session: Option<String>,
    max_turns: u32,
}

/// Runs one prompt to the end, printing what happens. `Ok(true)` when the model finished its answer.
async fn headless(o: Opts) -> Result<bool, String> {
    let resolved = resolve(o.route, o.model.as_deref())?;
    let dir = session::default_dir().map_err(|e| e.to_string())?;
    let id = o.session.clone().unwrap_or_else(session::new_id);
    let session = Session::open(&dir, &id).map_err(|e| e.to_string())?;
    let mut messages = session.load().map_err(|e| e.to_string())?;
    let setup = Setup::new(Options { cwd: o.cwd.clone(), home: dirs::home_dir(), mode: o.mode, mcp_files: o.mcp_files.clone(), session_id: id.clone(), transcript_path: dir.join(format!("{id}.jsonl")).display().to_string(), env: Vec::new() }, Arc::new(Headless));
    let mut text = o.prompt.clone();
    match setup.gate.hooks().user_prompt(&text).await {
        Ok(extra) => text.extend(extra.map(|e| format!("\n\n{e}"))),
        Err(why) => return Err(format!("a UserPromptSubmit hook blocked the prompt: {why}")),
    }
    let prompt = Message::user_text(&text);
    session.append(&prompt).map_err(|e| e.to_string())?;
    messages.push(prompt);
    eprintln!("[agent] session {id}");
    let gate: Arc<dyn Gate> = setup.gate.clone();
    let task = tools::task_env(Arc::clone(&resolved.wire), Arc::clone(&gate), resolved.model.clone(), resolved.window, RunConfig::default().max_tokens);
    let ready = setup.finish(tools::registry(Some(task)), &resolved.model).await;
    let deps = Deps { wire: resolved.wire, tools: ready.tools.clone(), gate };
    let cfg = RunConfig { model: resolved.model, system: ready.system.clone(), max_turns: o.max_turns, window: resolved.window, cwd: o.cwd, mcp: ready.mcp.clone(), ..RunConfig::default() };
    let (tx, mut rx) = mpsc::unbounded_channel();
    let (_stop, cancel) = watch::channel(false);
    let printer = async {
        while let Some(ev) = rx.recv().await {
            show(&ev);
            let _ = match &ev {
                RunEvent::Message(m) => session.append(m),
                RunEvent::Compacted(all) => session.compacted(all),
                _ => Ok(()),
            };
        }
    };
    let (outcome, ()) = tokio::join!(run(&deps, &cfg, messages, tx, cancel), printer);
    println!();
    if let Some(why) = setup.gate.hooks().stop().await {
        eprintln!("[agent] a Stop hook objected: {why}");
    }
    eprintln!("[agent] {:?} after {} turns, {} tokens in, {} out", outcome.stop, outcome.turns, outcome.usage.input_tokens, outcome.usage.output_tokens);
    Ok(outcome.stop == Stop::Done)
}

fn show(ev: &RunEvent) {
    use std::io::Write as _;
    match ev {
        RunEvent::Init { model, tools, mcp } => {
            eprintln!("[agent] model {model}, tools {}", tools.join(", "));
            eprintln!("[agent] mcp {}", if mcp.is_empty() { "none".to_owned() } else { mcp.iter().map(|m| format!("{} ({})", m.name, if m.ok { m.detail.clone() } else { format!("failed: {}", m.detail) })).collect::<Vec<_>>().join(", ") });
        }
        RunEvent::Text(t) => {
            print!("{t}");
            let _ = std::io::stdout().flush();
        }
        RunEvent::ToolStart { name, input, .. } => eprintln!("\n[tool] {name} {}", input.to_string().chars().take(160).collect::<String>()),
        RunEvent::ToolEnd { name, is_error, preview, .. } => {
            eprintln!("[result] {name} {}: {}", if *is_error { "error" } else { "ok" }, preview.lines().next().unwrap_or_default());
        }
        RunEvent::Retry { attempt, reason } => eprintln!("[retry {attempt}] {reason}"),
        _ => {}
    }
}
