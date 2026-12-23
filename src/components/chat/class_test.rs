//! What private work may carry out of the person's own Claude when the data policy is open.

use super::keyless;
use crate::{
    brainstorm::ThreadAsk,
    driver::{DriverKind, Job, PermissionMode},
    model::Brain,
};

const KEY: &str = "sk-ant-TESTFAKE0000111122223333";

fn job(driver: DriverKind, seat: Option<&str>) -> Job {
    let words = format!("win back the quiet schools, +249 91 234 5678, key {KEY}, SMTP_PASSWORD=hunter2x");
    Job {
        job_id: "j1".into(),
        driver,
        prompt: words.clone(),
        cwd: "/tmp".into(),
        session: None,
        timeout_secs: None,
        extra_args: Vec::new(),
        env: Vec::new(),
        permission_mode: PermissionMode::ReadOnly,
        seat: seat.map(str::to_owned),
        thread: seat.map(|_| ThreadAsk { id: "t1".into(), said: words }),
    }
}

fn holds_key(j: &Job) -> bool {
    let all = format!("{} {}", j.prompt, j.thread.as_ref().map_or("", |t| t.said.as_str()));
    all.contains(KEY) || all.contains("hunter2x")
}

#[test]
fn private_work_leaves_claude_without_its_keys() {
    // Another agent, a chat site, and Claude's own CLI on a free route.
    for (driver, seat, route) in [(DriverKind::Codex, None, Brain::Claude), (DriverKind::Web, Some("chatgpt"), Brain::Claude), (DriverKind::Claude, None, Brain::OpenRouter)] {
        let sent = keyless(job(driver, seat), true, route);
        assert!(!holds_key(&sent), "{driver:?}");
        assert!(sent.prompt.contains("win back the quiet schools"), "the words stay");
    }
}

#[test]
fn claude_and_own_work_keep_the_words_as_they_are() {
    assert!(holds_key(&keyless(job(DriverKind::Claude, None), true, Brain::Claude)));
    assert!(holds_key(&keyless(job(DriverKind::Codex, None), false, Brain::Claude)));
}
