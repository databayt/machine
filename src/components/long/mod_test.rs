use std::{collections::VecDeque, fs, future::Future, path::Path, sync::Mutex};

use super::*;
use crate::{
    pack::DataClass,
    server::{Call, Program, RunOut, Runner},
    tasks::model::{KunBlock, Task, TaskStatus},
};

/// Records every call and answers from a queue (an empty queue answers "exit 0, nothing printed").
struct Fake {
    calls: Mutex<Vec<Call>>,
    replies: Mutex<VecDeque<Result<RunOut, String>>>,
}

impl Fake {
    fn with(replies: Vec<Result<RunOut, String>>) -> Self {
        Self { calls: Mutex::new(Vec::new()), replies: Mutex::new(replies.into()) }
    }
    fn argvs(&self) -> Vec<Vec<String>> {
        self.calls.lock().unwrap().iter().map(|c| c.args.clone()).collect()
    }
    fn count(&self) -> usize {
        self.calls.lock().unwrap().len()
    }
}

impl Runner for Fake {
    fn run(&self, call: &Call) -> impl Future<Output = Result<RunOut, String>> + Send {
        self.calls.lock().unwrap().push(call.clone());
        let reply = self.replies.lock().unwrap().pop_front().unwrap_or_else(|| Ok(RunOut { code: Some(0), ..RunOut::default() }));
        async move { reply }
    }
}

// Both return the queue's own type so a test can list replies and errors side by side.
#[allow(clippy::unnecessary_wraps)]
fn ok(stdout: &str) -> Result<RunOut, String> {
    Ok(RunOut { code: Some(0), stdout: stdout.to_owned(), stderr: String::new() })
}

#[allow(clippy::unnecessary_wraps)]
fn failed(stderr: &str) -> Result<RunOut, String> {
    Ok(RunOut { code: Some(1), stdout: String::new(), stderr: stderr.to_owned() })
}

const NEW_SOURCE: &str = "const USAGE = 'usage: kun-long \"<goal>\" --parent databayt/<repo>#<n> | status --json | log <n> --json';";
const OLD_SOURCE: &str = "const USAGE = 'usage: kun-long \"<goal>\" [--repo R]\n kun-long run <n> | status | stop <n|all> | resume <n> | log <n>';";

fn kun_with(source: Option<&str>) -> tempfile::TempDir {
    let kun = tempfile::tempdir().unwrap();
    if let Some(text) = source {
        let path = kun.path().join(SCRIPT);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }
    kun
}

fn task(id: &str, title: &str) -> Task {
    Task {
        id: id.into(),
        repo: "hogwarts".into(),
        number: 501,
        title: title.into(),
        url: String::new(),
        department: "sales".into(),
        status: TaskStatus::Todo,
        holder: None,
        priority: None,
        sprint: None,
        order: 0,
        auto: false,
        kun: KunBlock::default(),
        after_open: Vec::new(),
        body: String::new(),
        updated_at: String::new(),
        created_at: None,
        assignee: None,
        film: None,
        formula: None,
        points: None,
        is_private: false,
    }
}

const ID: &str = "databayt/hogwarts#501";

fn run_row(n: u32, parent: Option<&str>) -> String {
    let parent = parent.map_or_else(|| "null".to_owned(), |p| format!("\"{p}\""));
    format!(
        r#"{{"n":{n},"repo":"databayt/hogwarts","title":"long: x","url":"https://github.com/databayt/hogwarts/issues/{n}","labels":["long","to:fcc"],"running":true,"paused":false,"last":"2026-11-30T10:00:00Z","parent":{parent},"agent":"fcc","private":false,"steps":[{{"text":"one","done":true}},{{"text":"two","done":false}}],"done":1,"total":2}}"#
    )
}

fn script_arg(kun: &Path) -> String {
    kun.join(SCRIPT).display().to_string()
}

// ---------------------------------------------------------------- the old-copy guard

#[test]
fn a_new_long_script_is_told_from_an_old_one_by_its_usage_text() {
    assert!(source_is_new(NEW_SOURCE));
    assert!(!source_is_new(OLD_SOURCE));
    // One marker is not enough: a version that has --parent but no status --json would still file an issue.
    assert!(!source_is_new("kun-long \"<goal>\" --parent databayt/<repo>#<n>"));
    assert!(!source_is_new("kun-long status --json"));
    assert!(!source_is_new(""));
}

#[tokio::test]
async fn an_older_kun_runs_nothing_and_offers_nothing() {
    let old = kun_with(Some(OLD_SOURCE));
    let none = kun_with(None);
    for kun in [&old, &none] {
        let fake = Fake::with(vec![ok("[]")]);
        let listed = status_with(&fake, kun.path()).await;
        assert_eq!(listed, LongList::unavailable(None));
        assert_eq!(fake.count(), 0);
        assert!(matches!(start_with(&fake, kun.path(), &task(ID, "Fix the thing")).await, Err(LongError::Older)));
        assert!(matches!(stop_with(&fake, kun.path(), 7).await, Err(LongError::Older)));
        assert!(matches!(resume_with(&fake, kun.path(), 7).await, Err(LongError::Older)));
        assert_eq!(log_with(&fake, kun.path(), 7).await, serde_json::json!([]));
        assert_eq!(fake.count(), 0);
    }
}

// ---------------------------------------------------------------- the goal

#[test]
fn the_goal_is_the_title_cleaned_and_capped() {
    assert_eq!(goal_from_title("  Fix the  login\tpage\n now ").as_deref(), Some("Fix the login page now"));
    // Control characters become spaces, never part of a word.
    assert_eq!(goal_from_title("a\u{0}b\u{7}c").as_deref(), Some("a b c"));
    // A goal can never look like an option.
    assert_eq!(goal_from_title("--private stop").as_deref(), Some("private stop"));
    assert_eq!(goal_from_title("- - x").as_deref(), Some("- x"));
    assert_eq!(goal_from_title(""), None);
    assert_eq!(goal_from_title("  \n\t "), None);
    assert_eq!(goal_from_title("---"), None);
    let long = "ب".repeat(500);
    assert_eq!(goal_from_title(&long).unwrap().chars().count(), GOAL_MAX);
}

// ---------------------------------------------------------------- private

#[test]
fn private_is_decided_here_and_unknown_is_private() {
    use DataClass::{Own, Private};
    // The task's own flag wins over everything.
    assert!(is_private_run(true, Some(Own), Some(Own)));
    // Else the formula's class, else the department's.
    assert!(!is_private_run(false, Some(Own), Some(Private)));
    assert!(is_private_run(false, Some(Private), Some(Own)));
    assert!(is_private_run(false, None, Some(Private)));
    assert!(!is_private_run(false, None, Some(Own)));
    // Nothing known: private.
    assert!(is_private_run(false, None, None));
}

#[test]
fn private_reads_the_departments_files() {
    let kun = tempfile::tempdir().unwrap();
    let dept = kun.path().join("departments").join("sales");
    fs::create_dir_all(dept.join("formulas")).unwrap();
    fs::write(dept.join("pack.json"), r#"{"data":"private"}"#).unwrap();
    fs::write(dept.join("formulas").join("sales.research.md"), "---\n{\"data\":\"own\"}\n---\nbody").unwrap();
    let mut t = task(ID, "x");
    // A private department with no formula is private.
    assert!(task_is_private_run(kun.path(), &t));
    // A formula that says own lifts it.
    t.formula = Some("sales.research".into());
    assert!(!task_is_private_run(kun.path(), &t));
    // A formula that does not exist leaves the department's class.
    t.formula = Some("sales.nope".into());
    assert!(task_is_private_run(kun.path(), &t));
    // The task's flag is private whatever the formula says.
    t.formula = Some("sales.research".into());
    t.is_private = true;
    assert!(task_is_private_run(kun.path(), &t));
    // A department name that is not valid cannot be read: private.
    let mut bad = task(ID, "x");
    bad.department = "../x".into();
    assert!(task_is_private_run(kun.path(), &bad));
}

// ---------------------------------------------------------------- argv

#[test]
fn start_argv_puts_every_option_before_the_goal() {
    let args = start_args("/k/long.mjs", ID, "Fix it", false).unwrap();
    assert_eq!(args, ["/k/long.mjs", "--parent", ID, "--in", "databayt/hogwarts", "--repo", "hogwarts", "Fix it"]);
    let private = start_args("/k/long.mjs", ID, "Fix it", true).unwrap();
    assert_eq!(private, ["/k/long.mjs", "--parent", ID, "--in", "databayt/hogwarts", "--repo", "hogwarts", "--private", "Fix it"]);
    // Never the agent: the app does not choose where a run executes.
    assert!(!args.iter().chain(&private).any(|a| a == "--to" || a == "--machine"));
    assert!(start_args("/k/long.mjs", "databayt/x", "g", false).is_none());
    assert!(start_args("/k/long.mjs", "databayt/a b#1", "g", false).is_none());
    assert!(start_args("/k/long.mjs", "other/x#1", "g", false).is_none());
}

#[tokio::test]
async fn start_runs_node_with_one_goal_argument_and_returns_the_new_issue() {
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![ok("[]"), ok("https://github.com/databayt/hogwarts/issues/777\nstarted on this machine (pid 1); log /x\n")]);
    // A goal that looks like a command stays one element after the options.
    let started = start_with(&fake, kun.path(), &task(ID, "stop --json now")).await.unwrap();
    assert_eq!(started, LongStarted { url: "https://github.com/databayt/hogwarts/issues/777".to_owned(), number: 777 });
    let calls = fake.calls.lock().unwrap().clone();
    assert_eq!(calls.len(), 2);
    assert_eq!(calls[0].program, Program::Node);
    assert_eq!(calls[0].args, [script_arg(kun.path()).as_str(), "status", "--json"]);
    assert_eq!(calls[1].timeout, START_TIMEOUT);
    // sales has no pack file here, so its class is the plain default (own): no private flag.
    assert_eq!(
        calls[1].args,
        [script_arg(kun.path()).as_str(), "--parent", ID, "--in", "databayt/hogwarts", "--repo", "hogwarts", "stop --json now"]
    );
}

#[tokio::test]
async fn a_private_department_adds_the_private_flag_and_nothing_else() {
    let kun = kun_with(Some(NEW_SOURCE));
    let dept = kun.path().join("departments").join("sales");
    fs::create_dir_all(&dept).unwrap();
    fs::write(dept.join("pack.json"), r#"{"data":"private"}"#).unwrap();
    let fake = Fake::with(vec![ok("[]"), ok("https://github.com/databayt/kun/issues/5\n")]);
    start_with(&fake, kun.path(), &task(ID, "Fix")).await.unwrap();
    let plain = start_args(&script_arg(kun.path()), ID, "Fix", false).unwrap();
    let mut expected = plain.clone();
    expected.insert(plain.len() - 1, "--private".to_owned());
    assert_eq!(fake.argvs()[1], expected);
}

#[tokio::test]
async fn start_refuses_a_second_run_for_the_same_parent_and_runs_nothing() {
    let kun = kun_with(Some(NEW_SOURCE));
    let listed = format!("[{},{}]", run_row(9, Some("databayt/other#1")), run_row(10, Some(ID)));
    let fake = Fake::with(vec![ok(&listed)]);
    assert!(matches!(start_with(&fake, kun.path(), &task(ID, "Fix")).await, Err(LongError::Exists)));
    assert_eq!(fake.count(), 1);
}

#[tokio::test]
async fn start_refuses_when_the_status_cannot_be_read_or_the_title_is_empty() {
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![ok("not json")]);
    assert!(start_with(&fake, kun.path(), &task(ID, "Fix")).await.is_err());
    assert_eq!(fake.count(), 1);
    let fake = Fake::with(vec![]);
    assert!(matches!(start_with(&fake, kun.path(), &task(ID, "  ")).await, Err(LongError::NoGoal)));
    assert!(matches!(start_with(&fake, kun.path(), &task("bad id", "Fix")).await, Err(LongError::BadTask)));
    assert_eq!(fake.count(), 0);
}

#[tokio::test]
async fn a_failed_start_gives_the_scripts_last_line() {
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![ok("[]"), failed("noise\nrefused: a secret\n")]);
    let err = start_with(&fake, kun.path(), &task(ID, "Fix")).await.unwrap_err();
    assert_eq!(err.to_string(), "refused: a secret");
    // Output with no issue address in it is not a start.
    let fake = Fake::with(vec![ok("[]"), ok("hello\n")]);
    assert!(start_with(&fake, kun.path(), &task(ID, "Fix")).await.is_err());
}

// ---------------------------------------------------------------- stop, resume, log

#[tokio::test]
async fn stop_and_resume_take_only_a_listed_run() {
    let kun = kun_with(Some(NEW_SOURCE));
    let listed = format!("[{}]", run_row(10, Some(ID)));
    let fake = Fake::with(vec![ok(&listed), ok("#10: stop requested")]);
    stop_with(&fake, kun.path(), 10).await.unwrap();
    assert_eq!(fake.argvs()[1], [script_arg(kun.path()).as_str(), "stop", "10"]);
    let fake = Fake::with(vec![ok(&listed), ok("#10: resumed")]);
    resume_with(&fake, kun.path(), 10).await.unwrap();
    assert_eq!(fake.argvs()[1], [script_arg(kun.path()).as_str(), "resume", "10"]);
    // A number that is not in the list is refused before the verb runs ("stop all" can never be sent either).
    let fake = Fake::with(vec![ok(&listed)]);
    assert!(matches!(stop_with(&fake, kun.path(), 11).await, Err(LongError::NotFound)));
    assert_eq!(fake.count(), 1);
}

#[tokio::test]
async fn the_log_is_an_array_and_empty_on_any_failure() {
    let kun = kun_with(Some(NEW_SOURCE));
    let fake = Fake::with(vec![ok("noise\n[{\"t\":1},{\"t\":2}]\n")]);
    assert_eq!(log_with(&fake, kun.path(), 10).await, serde_json::json!([{"t": 1}, {"t": 2}]));
    assert_eq!(fake.argvs()[0], [script_arg(kun.path()).as_str(), "log", "10", "--json", "--tail", "40"]);
    let fake = Fake::with(vec![failed("boom")]);
    assert_eq!(log_with(&fake, kun.path(), 10).await, serde_json::json!([]));
    let fake = Fake::with(vec![ok("{\"not\":\"an array\"}")]);
    assert_eq!(log_with(&fake, kun.path(), 10).await, serde_json::json!([]));
}

// ---------------------------------------------------------------- reading status

#[test]
fn status_rows_are_read_leniently() {
    let out = format!("[{},{{\"n\":0,\"repo\":\"x\"}},{{\"repo\":\"no number\"}},3,{}]", run_row(10, Some(ID)), run_row(11, Some("not a parent")));
    let runs = parse_status(&out).unwrap();
    assert_eq!(runs.len(), 2);
    assert_eq!((runs[0].n, runs[0].done, runs[0].total, runs[0].running), (10, 1, 2, true));
    assert_eq!(runs[0].steps, vec![LongStep { text: "one".into(), done: true }, LongStep { text: "two".into(), done: false }]);
    assert_eq!(runs[0].parent.as_deref(), Some(ID));
    // A parent that is not a task id reads as none, so it can never match a task.
    assert_eq!(runs[1].parent, None);
    assert_eq!(parse_status("[]"), Some(Vec::new()));
    assert_eq!(parse_status("nothing"), None);
    assert_eq!(parse_status("{\"n\":1}"), None);
    // The counts fall back to the steps when kun leaves them out.
    let bare = parse_status(r#"[{"n":4,"repo":"r","steps":[{"text":"a","done":true},{"text":"b"}]}]"#).unwrap();
    assert_eq!((bare[0].done, bare[0].total), (1, 2));
}

#[test]
fn the_page_never_gets_the_agent_or_the_labels() {
    let runs = parse_status(&format!("[{}]", run_row(10, Some(ID)))).unwrap();
    let json = serde_json::to_string(&runs[0]).unwrap();
    assert!(!json.contains("fcc") && !json.contains("agent") && !json.contains("labels"));
    assert!(json.contains("\"private\":false"));
}

#[tokio::test]
async fn a_failed_status_is_unavailable_with_one_line() {
    let kun = kun_with(Some(NEW_SOURCE));
    let listed = status_with(&Fake::with(vec![failed("gh: not logged in")]), kun.path()).await;
    assert_eq!(listed, LongList::unavailable(Some("gh: not logged in".to_owned())));
    let listed = status_with(&Fake::with(vec![Err("the script took more than 30 s".to_owned())]), kun.path()).await;
    assert!(!listed.available && listed.runs.is_empty());
    let listed = status_with(&Fake::with(vec![ok("[]")]), kun.path()).await;
    assert_eq!(listed, LongList { available: true, runs: Vec::new(), error: None });
}

#[test]
fn the_new_issue_is_the_first_github_issue_address() {
    assert_eq!(parse_started("https://github.com/databayt/kun/issues/12\nmore").map(|s| s.number), Some(12));
    assert_eq!(parse_started("log: https://github.com/databayt/kun/issues/12"), None);
    assert_eq!(parse_started("https://github.com/databayt/kun/pull/12"), None);
    assert_eq!(parse_started("https://github.com/databayt/kun/issues/x"), None);
    assert_eq!(parse_started(""), None);
}

#[test]
fn a_run_is_matched_to_its_task_by_parent() {
    let runs = parse_status(&format!("[{},{}]", run_row(9, Some("databayt/other#1")), run_row(10, Some(ID)))).unwrap();
    assert_eq!(run_for(&runs, ID).map(|r| r.n), Some(10));
    assert!(run_for(&runs, "databayt/hogwarts#502").is_none());
}
