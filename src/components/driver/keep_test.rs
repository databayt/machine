use super::*;
use crate::driver::PermissionMode;

fn job(session: &str, prose: &str) -> Job {
    let extra = [PROMPT_FLAG, PIPE, "--model", "opus", PROSE_FLAG, prose].map(String::from).to_vec();
    Job { seat: None, thread: None, job_id: "j".into(), driver: DriverKind::Claude, prompt: "hi".into(), cwd: "/tmp".into(), session: Some(session.into()), timeout_secs: None, extra_args: extra, env: vec![(BUS_ENV.into(), "tok".into())], permission_mode: PermissionMode::Auto }
}

#[test]
fn only_what_the_process_was_started_with_decides() {
    let first = job("s", "a new chat's context");
    let mut next = job("s", "another line");
    next.env = vec![(BUS_ENV.into(), "other".into())];
    assert_eq!(key(&first), key(&next));
    for change in [|j: &mut Job| j.cwd = "/".into(), |j: &mut Job| j.permission_mode = PermissionMode::Bypass, |j: &mut Job| j.extra_args[3] = "haiku".into(), |j: &mut Job| j.env.push(("A".into(), "b".into()))] {
        let mut other = first.clone();
        change(&mut other);
        assert_ne!(key(&first), key(&other));
    }
    assert!(may_keep(&first));
    let mut free = first.clone();
    free.env.push(("ANTHROPIC_BASE_URL".into(), "http://127.0.0.1:1".into()));
    let mut timed = first.clone();
    timed.timeout_secs = Some(5);
    let mut one_shot = first;
    one_shot.extra_args.drain(..2);
    assert!(!may_keep(&free) && !may_keep(&timed) && !may_keep(&one_shot));
}

/// One test for the one slot: `cat` stands in for Claude, it gives back what it is sent.
#[cfg(unix)]
#[tokio::test]
async fn a_chat_gets_its_own_open_process_once_and_nobody_elses() {
    use tokio::io::AsyncBufReadExt as _;
    let parked = |said: &'static str, session: &'static str| async move {
        let mut child = tokio::process::Command::new("sh").args(["-c", said]).stdin(std::process::Stdio::piped()).stdout(std::process::Stdio::piped()).kill_on_drop(true).spawn().unwrap();
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let pipe = Pipe::open(child.stdin.take().unwrap(), &job(session, ""));
        assert!(lines.next_line().await.unwrap().unwrap().contains("user"));
        park(child, lines, pipe, session.to_owned(), &job(session, ""));
    };
    parked("cat", "keep-a").await;
    assert!(take(&job("keep-b", "")).await.is_none(), "another chat");
    assert_eq!(token(&job("keep-a", "x")).as_deref(), Some("tok"));
    let mut kept = take(&job("keep-a", "x")).await.expect("the chat's own");
    kept.pipe.next("again");
    assert!(kept.lines.next_line().await.unwrap().unwrap().contains("again"));
    assert!(take(&job("keep-a", "")).await.is_none(), "it is in use");
    // One that spoke by itself, and one that ended, are not used.
    parked(r#"read x; echo "$x"; echo '{"type":"assistant"}'; cat"#, "keep-c").await;
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert!(take(&job("keep-c", "")).await.is_none());
    parked(r#"read x; echo "$x""#, "keep-d").await;
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert!(take(&job("keep-d", "")).await.is_none());
    // Another mode starts a new one, and the open one is closed.
    parked("cat", "keep-e").await;
    let mut other = job("keep-e", "");
    other.permission_mode = PermissionMode::Bypass;
    assert!(take(&other).await.is_none() && token(&job("keep-e", "")).is_none());
}
