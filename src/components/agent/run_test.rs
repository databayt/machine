use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use serde_json::{Value, json};
use tokio::sync::{mpsc, watch};

use super::{
    fake::{Fake, text_turn, tool_turn},
    model::{Block, MALFORMED_KEY, Message, ResultBlock, Role},
    run::{AllowAll, Deps, Gate, Outcome, RunConfig, RunEvent, Stop, Verdict, run},
    tool::{Registry, Tool, ToolCtx, ToolOutput},
    wire::BoxFut,
};

type Log = Arc<Mutex<Vec<String>>>;

struct Probe {
    name: &'static str,
    ro: bool,
    ms: u64,
    hang: bool,
    log: Log,
}

impl Tool for Probe {
    fn name(&self) -> &str {
        self.name
    }

    fn description(&self) -> &'static str {
        "a test tool"
    }

    fn schema(&self) -> Value {
        json!({"type": "object"})
    }

    fn read_only(&self) -> bool {
        self.ro
    }

    fn run<'a>(&'a self, _ctx: &'a ToolCtx, _input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            self.log.lock().unwrap().push(format!("start:{}", self.name));
            if self.hang {
                std::future::pending::<()>().await;
            }
            tokio::time::sleep(Duration::from_millis(self.ms)).await;
            self.log.lock().unwrap().push(format!("end:{}", self.name));
            ToolOutput::text(format!("{} done", self.name))
        })
    }
}

fn probe(name: &'static str, ro: bool, ms: u64, hang: bool, log: &Log) -> Arc<dyn Tool> {
    Arc::new(Probe { name, ro, ms, hang, log: Arc::clone(log) })
}

fn deps(fake: Arc<Fake>, tools: Vec<Arc<dyn Tool>>, gate: Arc<dyn Gate>) -> Deps {
    let mut reg = Registry::new();
    for t in tools {
        reg.add(t);
    }
    Deps { wire: fake, tools: reg, gate }
}

fn cfg() -> RunConfig {
    RunConfig { model: "m".into(), ..RunConfig::default() }
}

async fn go(d: &Deps, c: &RunConfig) -> (Outcome, Vec<RunEvent>) {
    let (tx, mut rx) = mpsc::unbounded_channel();
    let (_keep, cancel) = watch::channel(false);
    let out = run(d, c, vec![Message::user_text("go")], tx, cancel).await;
    let mut evs = Vec::new();
    while let Ok(e) = rx.try_recv() {
        evs.push(e);
    }
    (out, evs)
}

/// The invariant: every `tool_use` is answered once, in order, by the user message right after it.
fn assert_valid(messages: &[Message]) {
    for (i, m) in messages.iter().enumerate() {
        let uses: Vec<&str> = m.tool_uses().iter().map(|(id, _, _)| *id).collect();
        if m.role != Role::Assistant || uses.is_empty() {
            continue;
        }
        let next = messages.get(i + 1).expect("a tool_use needs a following user message");
        assert_eq!(next.role, Role::User);
        let answers: Vec<&str> = next
            .content
            .iter()
            .filter_map(|b| if let Block::ToolResult { tool_use_id, .. } = b { Some(tool_use_id.as_str()) } else { None })
            .collect();
        assert_eq!(uses, answers, "results match the calls, once each, in order");
    }
}

fn result_text(m: &Message, n: usize) -> (String, bool) {
    match &m.content[n] {
        Block::ToolResult { content, is_error, .. } => {
            let t = content.iter().map(|c| if let ResultBlock::Text { text } = c { text.clone() } else { String::new() }).collect::<String>();
            (t, *is_error)
        }
        other => panic!("not a result: {other:?}"),
    }
}

#[tokio::test]
async fn read_only_tools_run_together() {
    let log: Log = Log::default();
    let fake = Arc::new(Fake::new(vec![tool_turn(&[("a", "slow1", json!({})), ("b", "slow2", json!({}))], 10), text_turn("done", 10)]));
    let d = deps(fake, vec![probe("slow1", true, 200, false, &log), probe("slow2", true, 200, false, &log)], Arc::new(AllowAll));
    let t = Instant::now();
    let (out, _) = go(&d, &cfg()).await;
    assert!(t.elapsed() < Duration::from_millis(380), "took {:?}", t.elapsed());
    assert_eq!(out.stop, Stop::Done);
    assert_valid(&out.messages);
    assert_eq!(log.lock().unwrap()[..2], ["start:slow1", "start:slow2"]);
}

#[tokio::test]
async fn one_writer_makes_the_batch_sequential_and_results_keep_their_order() {
    let log: Log = Log::default();
    let fake = Arc::new(Fake::new(vec![tool_turn(&[("a", "reader", json!({})), ("b", "writer", json!({})), ("c", "reader", json!({}))], 10), text_turn("done", 10)]));
    let d = deps(fake, vec![probe("reader", true, 20, false, &log), probe("writer", false, 20, false, &log)], Arc::new(AllowAll));
    let (out, _) = go(&d, &cfg()).await;
    assert_eq!(*log.lock().unwrap(), ["start:reader", "end:reader", "start:writer", "end:writer", "start:reader", "end:reader"]);
    assert_valid(&out.messages);
    assert_eq!(out.messages[2].content.len(), 3, "one user message holds all results");
}

#[tokio::test]
async fn results_follow_call_order_not_finish_order() {
    let log: Log = Log::default();
    let fake = Arc::new(Fake::new(vec![tool_turn(&[("a", "slow", json!({})), ("b", "quick", json!({}))], 10), text_turn("ok", 10)]));
    let d = deps(fake, vec![probe("slow", true, 120, false, &log), probe("quick", true, 1, false, &log)], Arc::new(AllowAll));
    let (out, _) = go(&d, &cfg()).await;
    assert_eq!(result_text(&out.messages[2], 0).0, "slow done");
    assert_eq!(result_text(&out.messages[2], 1).0, "quick done");
}

#[tokio::test]
async fn cancel_during_a_tool_leaves_a_valid_transcript() {
    let log: Log = Log::default();
    let fake = Arc::new(Fake::new(vec![tool_turn(&[("a", "stuck", json!({})), ("b", "after", json!({}))], 10)]));
    let d = deps(fake, vec![probe("stuck", false, 0, true, &log), probe("after", false, 0, false, &log)], Arc::new(AllowAll));
    let (tx, _rx) = mpsc::unbounded_channel();
    let (stop, cancel) = watch::channel(false);
    let c = cfg();
    let handle = tokio::spawn(async move { run(&d, &c, vec![Message::user_text("go")], tx, cancel).await });
    tokio::time::sleep(Duration::from_millis(60)).await;
    stop.send(true).unwrap();
    let out = handle.await.unwrap();
    assert_eq!(out.stop, Stop::Cancelled);
    assert_valid(&out.messages);
    assert_eq!(result_text(&out.messages[2], 0), ("interrupted".into(), true));
    assert_eq!(result_text(&out.messages[2], 1), ("interrupted".into(), true));
    assert!(!log.lock().unwrap().contains(&"start:after".to_owned()), "a tool not yet started never starts");
}

#[tokio::test]
async fn cancel_during_the_stream_drops_the_half_answer() {
    let mut fake = Fake::new(vec![text_turn("never seen", 10)]);
    fake.delay = Duration::from_secs(5);
    let d = deps(Arc::new(fake), vec![], Arc::new(AllowAll));
    let (tx, _rx) = mpsc::unbounded_channel();
    let (stop, cancel) = watch::channel(false);
    let c = cfg();
    let handle = tokio::spawn(async move { run(&d, &c, vec![Message::user_text("go")], tx, cancel).await });
    tokio::time::sleep(Duration::from_millis(50)).await;
    stop.send(true).unwrap();
    let out = handle.await.unwrap();
    assert_eq!(out.stop, Stop::Cancelled);
    assert_eq!(out.messages.len(), 1);
}

#[tokio::test]
async fn an_unknown_tool_is_an_error_result_not_a_panic() {
    let fake = Arc::new(Fake::new(vec![tool_turn(&[("a", "nope", json!({}))], 10), text_turn("sorry", 10)]));
    let d = deps(fake, vec![], Arc::new(AllowAll));
    let (out, _) = go(&d, &cfg()).await;
    let (text, is_error) = result_text(&out.messages[2], 0);
    assert!(is_error && text.contains("no tool named `nope`"), "{text}");
    assert_eq!(out.stop, Stop::Done);
    assert_valid(&out.messages);
}

#[tokio::test]
async fn malformed_arguments_ask_the_model_to_retry_and_the_tool_does_not_run() {
    let log: Log = Log::default();
    let fake = Arc::new(Fake::new(vec![tool_turn(&[("a", "t", json!({ MALFORMED_KEY: "{\"path\":" }))], 10), text_turn("fixed", 10)]));
    let d = deps(fake, vec![probe("t", true, 0, false, &log)], Arc::new(AllowAll));
    let (out, _) = go(&d, &cfg()).await;
    let (text, is_error) = result_text(&out.messages[2], 0);
    assert!(is_error && text.contains("not valid JSON") && text.contains("again"), "{text}");
    assert!(log.lock().unwrap().is_empty());
    assert_valid(&out.messages);
}

#[tokio::test]
async fn max_turns_stops_with_a_valid_transcript() {
    let log: Log = Log::default();
    let script = (0..5).map(|i| tool_turn(&[(["a", "b", "c", "d", "e"][i], "t", json!({}))], 10)).collect();
    let d = deps(Arc::new(Fake::new(script)), vec![probe("t", true, 0, false, &log)], Arc::new(AllowAll));
    let (out, _) = go(&d, &RunConfig { max_turns: 2, ..cfg() }).await;
    assert_eq!((out.stop, out.turns), (Stop::MaxTurns, 2));
    assert_valid(&out.messages);
    assert_eq!(out.messages.last().unwrap().role, Role::User);
}

#[tokio::test]
async fn a_denied_call_is_answered_and_never_runs() {
    struct DenyWrites;
    impl Gate for DenyWrites {
        fn check<'a>(&'a self, tool: &'a str, _i: &'a Value) -> BoxFut<'a, Verdict> {
            Box::pin(async move { if tool == "writer" { Verdict::Deny("read-only mode".into()) } else { Verdict::Ask } })
        }
    }
    let log: Log = Log::default();
    let fake = Arc::new(Fake::new(vec![tool_turn(&[("a", "writer", json!({})), ("b", "reader", json!({}))], 10), text_turn("ok", 10)]));
    let d = deps(fake, vec![probe("writer", false, 0, false, &log), probe("reader", true, 0, false, &log)], Arc::new(DenyWrites));
    let (out, _) = go(&d, &cfg()).await;
    assert_eq!(result_text(&out.messages[2], 0), ("Not allowed: read-only mode".into(), true));
    assert!(result_text(&out.messages[2], 1).0.contains("approval"));
    assert!(log.lock().unwrap().is_empty());
    assert_valid(&out.messages);
}

#[tokio::test]
async fn compaction_summarises_all_but_the_last_turns() {
    let log: Log = Log::default();
    let t = |id: &'static str, ctx| tool_turn(&[(id, "t", json!({}))], ctx);
    let fake = Arc::new(Fake::new(vec![t("a", 10), t("b", 10), t("c", 10), t("d", 900), text_turn("the summary", 5), text_turn("all done", 20)]));
    let d = deps(Arc::clone(&fake), vec![probe("t", true, 0, false, &log)], Arc::new(AllowAll));
    let (out, evs) = go(&d, &RunConfig { window: 1000, keep_turns: 2, ..cfg() }).await;
    assert_eq!(out.stop, Stop::Done);
    let reqs = fake.requests.lock().unwrap();
    assert_eq!(reqs.len(), 6, "four turns, one summary call, one final turn");
    assert!(reqs[4].tools.is_empty(), "the summary call has no tools");
    assert!(reqs[4].messages[0].text().contains("<transcript>"));
    assert!(reqs[5].messages[0].text().starts_with("Summary of the earlier part"));
    assert_eq!(reqs[5].messages.len(), 5, "summary + the last two turns (4 messages)");
    assert!(evs.iter().any(|e| matches!(e, RunEvent::Compacted(_))));
    assert_valid(&reqs[5].messages);
}
