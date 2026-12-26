//! Several agents asked one question: read only, two at a time, with a stand-in for one that cannot answer.

use std::{
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::Duration,
};

use super::*;
use crate::{
    door::bus::{ImageJob, ImageOutcome, RunGuard, RunRecord},
    driver::{Event, Job, PermissionMode},
    model::Brain,
};

#[derive(Clone, Default)]
struct Fake {
    installed: Vec<DriverKind>,
    signed_out: Vec<DriverKind>,
    /// Starts, then says it is at its limit.
    spent: Vec<DriverKind>,
    jobs: Arc<Mutex<Vec<Job>>>,
    seats: Arc<Mutex<Vec<String>>>,
    now: Arc<AtomicUsize>,
    most: Arc<AtomicUsize>,
}

fn said(text: &str, ok: bool) -> Vec<Event> {
    vec![Event::Done { session: None, ok, result: Some(text.to_owned()) }]
}

impl Runner for Fake {
    fn available(&self, kind: DriverKind) -> bool {
        self.installed.contains(&kind)
    }
    fn blocked(&self, kind: DriverKind) -> Option<String> {
        self.signed_out.contains(&kind).then(|| "login: it needs a sign-in".to_owned())
    }
    fn images_ready(&self) -> bool {
        false
    }
    async fn hub_ready(&self) -> bool {
        false
    }
    fn image_root(&self) -> Option<PathBuf> {
        None
    }
    async fn agent(&self, job: &Job) -> Vec<Event> {
        self.jobs.lock().unwrap().push(job.clone());
        self.most.fetch_max(self.now.fetch_add(1, Ordering::SeqCst) + 1, Ordering::SeqCst);
        tokio::time::sleep(Duration::from_millis(30)).await;
        self.now.fetch_sub(1, Ordering::SeqCst);
        if self.spent.contains(&job.driver) {
            return said("Claude usage limit reached", false);
        }
        said(&format!("{} says yes", agent_id(job.driver)), true)
    }
    async fn image(&self, _job: &ImageJob) -> ImageOutcome {
        ImageOutcome::failed("no pictures here")
    }
}

impl Asker for Fake {
    async fn ask(&self, seat: &str, prompt: &str) -> Vec<Event> {
        self.seats.lock().unwrap().push(prompt.to_owned());
        said(&format!("{seat} says maybe"), true)
    }
}

fn all() -> Fake {
    Fake { installed: vec![DriverKind::Claude, DriverKind::Codex, DriverKind::Agy, DriverKind::Opencode, DriverKind::Hermes], ..Fake::default() }
}

fn chat(bus: &Bus, private: bool, locked: Option<DriverKind>) -> RunGuard {
    bus.register(RunRecord { job_id: "j".into(), root_job: "j".into(), private, mode: PermissionMode::ReadOnly, driver: DriverKind::Claude, route: Brain::Claude, locked, cwd: "/repo".into(), settings: None, depth: 0 }).unwrap()
}

async fn ask(fake: &Fake, private: bool, locked: Option<DriverKind>, who: &[&str]) -> Vec<PanelAnswer> {
    let bus = Bus::default();
    let guard = chat(&bus, private, locked);
    let who: Vec<Who> = who.iter().map(|w| Who::parse(w).unwrap()).collect();
    ask_all(&bus, fake, guard.token(), "j", "is it safe? key sk-ant-TESTFAKE0000111122223333", &who).await
}

#[tokio::test]
async fn everyone_answers_in_order_read_only_and_two_at_a_time() {
    let fake = all();
    let got = ask(&fake, false, None, &["agent:codex", "agent:opencode", "agent:agy", "seat:chatgpt"]).await;
    let from: Vec<&str> = got.iter().map(|a| a.from.as_str()).collect();
    assert_eq!(from, ["codex", "opencode", "agy", "chatgpt"]);
    assert!(got.iter().all(|a| a.ok));
    assert_eq!(fake.most.load(Ordering::SeqCst), 2, "the third waits for a place");
    let jobs = fake.jobs.lock().unwrap();
    assert!(jobs.iter().all(|j| j.permission_mode == PermissionMode::ReadOnly && j.cwd == "/repo"));
    assert!(jobs.iter().all(|j| !j.prompt.contains("TESTFAKE")) && fake.seats.lock().unwrap().iter().all(|p| !p.contains("TESTFAKE")), "no key leaves");
}

#[tokio::test]
async fn one_that_cannot_answer_is_replaced_by_one_nobody_asked() {
    // Codex is signed out, Antigravity is not here, opencode is asked already: Claude is the only one left for the first.
    let fake = Fake { installed: vec![DriverKind::Claude, DriverKind::Codex, DriverKind::Opencode], signed_out: vec![DriverKind::Codex], ..Fake::default() };
    let got = ask(&fake, false, None, &["agent:codex", "agent:opencode"]).await;
    assert_eq!((got[0].asked.as_str(), got[0].from.as_str(), got[0].ok), ("Codex", "claude", true));
    assert_eq!(got[1].from, "opencode");
    // A limit reached after the start is the same, and with nobody left the reason stays.
    let fake = Fake { installed: vec![DriverKind::Codex, DriverKind::Agy], spent: vec![DriverKind::Codex, DriverKind::Agy], ..Fake::default() };
    let got = ask(&fake, false, None, &["agent:codex"]).await;
    assert!(!got[0].ok && got[0].text.starts_with("limit:"), "{got:?}");
    assert_eq!(fake.jobs.lock().unwrap().len(), 2);
    // Hermes cannot only read.
    let got = ask(&all(), false, None, &["agent:hermes"]).await;
    assert_eq!((got[0].asked.as_str(), got[0].from.as_str()), ("Hermes", "codex"));
}

#[tokio::test]
async fn the_rules_of_the_bus_hold() {
    let fake = all();
    let got = ask(&fake, true, None, &["agent:codex", "seat:chatgpt", "agent:claude"]).await;
    assert!(!got[0].ok && !got[1].ok && got[2].ok, "private work stays on Claude: {got:?}");
    let got = ask(&fake, false, Some(DriverKind::Codex), &["agent:opencode"]).await;
    assert!(!got[0].ok, "a profile that fixes the agent fixes who may be asked");
    assert_eq!(fake.jobs.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn the_end_of_the_chats_run_ends_the_ones_it_asked() {
    let (bus, fake) = (Bus::default(), all());
    let guard = chat(&bus, false, None);
    let token = guard.token().to_owned();
    let who = [Who::Agent(DriverKind::Codex)];
    let (got, ()) = tokio::join!(ask_all(&bus, &fake, &token, "j", "q", &who), async {
        tokio::time::sleep(Duration::from_millis(5)).await;
        drop(guard);
    });
    assert!(!got[0].ok);
}

#[test]
fn only_known_targets_are_asked() {
    assert_eq!(Who::parse("agent:codex"), Some(Who::Agent(DriverKind::Codex)));
    assert_eq!(Who::parse("seat:chatgpt"), Some(Who::Seat("chatgpt".into())));
    for bad in ["kun", "agent:", "agent:web", "seat:", "seat:../x", "codex"] {
        assert_eq!(Who::parse(bad), None, "{bad}");
    }
}
