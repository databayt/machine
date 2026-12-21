use std::sync::mpsc;

use super::{
    super::{
        decide::decision,
        rule::{always, detail, trimmed},
    },
    *,
};
use crate::{
    door::bus::{CallerCtx, RunGuard},
    driver::{DriverKind, Job, PermissionMode},
    model::Brain,
};

fn started(bus: &Bus, job: &str) -> RunGuard {
    let j = Job { seat: None, thread: None, job_id: job.into(), driver: DriverKind::Claude, prompt: "hi".into(), cwd: ".".into(), session: None, permission_mode: PermissionMode::Manual, extra_args: Vec::new(), env: Vec::new(), timeout_secs: None };
    bus.attach(&j, &CallerCtx { private: false, locked: None, route: Brain::Claude, root_job: job.into(), workspace: None }).1.unwrap()
}

fn gate(timeout: Duration) -> (Arc<Gate>, Bus, mpsc::Receiver<Notice>) {
    let bus = Bus::default();
    let (tx, rx) = mpsc::channel();
    let tx = Mutex::new(tx);
    (Gate::with_timeout(bus.clone(), move |n| drop(lock(&tx).send(n)), timeout, timeout), bus, rx)
}

fn bash(command: &str) -> Value {
    json!({ "tool_name": "Bash", "input": { "command": command } })
}

fn allowed(r: &Response) -> bool {
    decision(r, &json!({}), None)["behavior"] == "allow"
}

async fn opened(g: &Gate) -> Ask {
    loop {
        if let Some(a) = g.open().into_iter().next() {
            return a;
        }
        tokio::time::sleep(Duration::from_millis(2)).await;
    }
}

async fn ask(g: &Arc<Gate>, token: &str, args: Value, with: Option<Answer>) -> Response {
    let (g2, token) = (Arc::clone(g), token.to_owned());
    let call = tokio::spawn(async move { g2.call(&token, TOOL, &args).await });
    if let Some(a) = with {
        assert!(g.answer(&opened(g).await.id, Reply::Step(a)));
    }
    call.await.unwrap()
}

#[tokio::test]
async fn a_yes_lets_one_step_through_and_anything_else_is_a_no() {
    let (g, bus, _rx) = gate(Duration::from_secs(5));
    let run = started(&bus, "job-a");
    assert!(allowed(&ask(&g, run.token(), bash("git push origin"), Some(Answer::Allow)).await));
    assert!(!allowed(&ask(&g, run.token(), bash("git push origin"), Some(Answer::Deny)).await), "a yes was for one step");
    assert!(!allowed(&g.call("not-a-token", TOOL, &bash("ls")).await));
    assert!(!allowed(&g.call(run.token(), TOOL, &json!({ "input": {} })).await));
    assert!(!g.answer("p99", Reply::Step(Answer::Allow)), "an answer to no question");
    let (quick, bus, rx) = gate(Duration::from_millis(20));
    let run = started(&bus, "job-b");
    assert!(!allowed(&ask(&quick, run.token(), bash("ls"), None).await), "nobody answered");
    assert!(matches!(rx.recv().unwrap(), Notice::Ask(_)) && matches!(rx.recv().unwrap(), Notice::Done(_)));
}

#[tokio::test]
async fn a_run_that_ends_takes_its_question_with_it() {
    let (g, bus, _rx) = gate(Duration::from_mins(1));
    let run = started(&bus, "job-c");
    let (g2, token) = (Arc::clone(&g), run.token().to_owned());
    let call = tokio::spawn(async move { g2.call(&token, TOOL, &bash("ls")).await });
    opened(&g).await;
    drop(run);
    assert!(!allowed(&call.await.unwrap()));
    assert!(g.open().is_empty());
}

#[tokio::test]
async fn always_holds_for_the_chat_and_no_other() {
    let (g, bus, _rx) = gate(Duration::from_millis(400));
    belongs("turn-1", "chat-1");
    belongs("turn-2", "chat-1");
    belongs("turn-3", "chat-2");
    let (one, two, three) = (started(&bus, "turn-1"), started(&bus, "turn-2"), started(&bus, "turn-3"));
    assert!(allowed(&ask(&g, one.token(), bash("git push origin"), Some(Answer::Always)).await));
    assert!(allowed(&ask(&g, two.token(), bash("git push origin main"), None).await), "the next turn of the same chat");
    assert!(!allowed(&ask(&g, two.token(), bash("git push; touch x"), None).await), "nothing rides along");
    assert!(!allowed(&ask(&g, two.token(), bash("git fetch origin"), None).await));
    assert!(!allowed(&ask(&g, three.token(), bash("git push origin"), None).await), "another chat");
}

#[test]
fn always_names_a_command_only_when_nothing_hides_behind_it() {
    let of = |c: &str| always("Bash", &json!({ "command": c }), false).unwrap();
    assert_eq!(of("npm test -- --watch"), "npm test …");
    for whole in ["git push && touch x", "git log $(x)", "rm old.txt", "python3 a.py", "FOO=1 git push", "ls", "git -C /x push", "sudo git push"] {
        assert_eq!(of(whole), whole);
    }
    assert_eq!(always("Bash", &json!({ "command": "x" }), true), None, "a cut command is not known whole");
    assert_eq!(always("Edit", &json!({}), true).as_deref(), Some("Edit"));
}

#[test]
fn the_card_shows_what_changes_and_no_credential() {
    assert_eq!(detail(&json!({ "file_path": "a", "old_string": "x\ny", "new_string": "z" })), "-x\n-y\n+z");
    let shown = detail(&json!({ "command": "ANTHROPIC_API_KEY=sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789 run" }));
    assert!(!shown.contains("sk-ant"), "{shown}");
    let (small, cut) = trimmed(&json!({ "content": "ب".repeat(5000), "n": 1 }), 4000);
    assert!(cut && small["n"] == 1 && small["content"].as_str().unwrap().len() < 4100);
}

#[test]
fn an_allowed_step_runs_exactly_as_it_was_asked() {
    let input = json!({ "command": "x".repeat(9000) });
    assert_eq!(decision(&verdict(true, ""), &input, None)["updatedInput"], input);
    assert_eq!(decision(&Response { ok: false, content: Vec::new(), error: None }, &input, None)["behavior"], "deny");
}

#[tokio::test]
async fn claudes_own_question_takes_answers_and_the_same_turn_goes_on() {
    let (g, bus, _rx) = gate(Duration::from_secs(5));
    let run = started(&bus, "job-q");
    let input = json!({ "questions": [{ "question": "Tea or coffee?", "header": "Drink", "options": [{ "label": "Tea", "description": "" }, { "label": "Coffee", "description": "" }] }] });
    let (g2, token, args) = (Arc::clone(&g), run.token().to_owned(), json!({ "tool_name": "AskUserQuestion", "input": input }));
    let call = tokio::spawn(async move { g2.call(&token, TOOL, &args).await });
    let open = opened(&g).await;
    assert!(open.always.is_none() && open.plan.is_none());
    assert_eq!(open.questions.as_ref().unwrap()["questions"][0]["question"], "Tea or coffee?");
    assert!(!g.answer(&open.id, Reply::Step(Answer::Allow)), "a question is not a yes or no");
    assert!(g.answer(&open.id, Reply::Answers([("Tea or coffee?".to_owned(), "Coffee".to_owned())].into())));
    let back = decision(&call.await.unwrap(), &input, Some("bypassPermissions"));
    assert_eq!(back["behavior"], "allow");
    assert_eq!(back["updatedInput"]["answers"]["Tea or coffee?"], "Coffee");
    assert_eq!(back["updatedInput"]["questions"], input["questions"]);
    assert!(back["updatedPermissions"].is_null(), "only a plan changes the mode");
}

#[tokio::test]
async fn an_accepted_plan_goes_on_in_the_chats_mode_and_a_change_goes_back() {
    let (g, bus, _rx) = gate(Duration::from_secs(5));
    let run = started(&bus, "job-p");
    let plan = json!({ "tool_name": "ExitPlanMode", "input": { "plan": "1. Do it" } });
    let yes = ask(&g, run.token(), plan.clone(), Some(Answer::Allow)).await;
    assert_eq!(decision(&yes, &plan["input"], Some("auto"))["updatedPermissions"], json!([{ "type": "setMode", "mode": "auto", "destination": "session" }]));
    assert!(decision(&yes, &plan["input"], None)["updatedPermissions"].is_null());
    let no = ask(&g, run.token(), plan.clone(), Some(Answer::Deny)).await;
    assert_eq!(decision(&no, &plan["input"], Some("auto"))["behavior"], "deny");
    let (g2, token, args) = (Arc::clone(&g), run.token().to_owned(), plan.clone());
    let call = tokio::spawn(async move { g2.call(&token, TOOL, &args).await });
    let open = opened(&g).await;
    assert_eq!(open.plan.as_deref(), Some("1. Do it"));
    assert!(!g.answer(&open.id, Reply::Step(Answer::Always)), "never always");
    assert!(g.answer(&open.id, Reply::Change("smaller".into())));
    let back = decision(&call.await.unwrap(), &plan["input"], Some("auto"));
    assert!(back["behavior"] == "deny" && back["message"].as_str().unwrap().contains("smaller"));
}
