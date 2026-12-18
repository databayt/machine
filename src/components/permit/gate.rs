//! The app's side of a question: check the run token against the bus, look at what this chat already allowed, show the
//! card, wait for the person, the clock or the end of the run. Anything but a yes is a no.

use std::{
    collections::{HashMap, HashSet},
    sync::{
        Arc, LazyLock, Mutex, MutexGuard,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};

use serde_json::{Value, json};
use tokio::sync::oneshot;

use super::{
    config::{PLAN_TOOL, QUESTION_TOOL, READ_TIMEOUT, TIMEOUT, TOOL},
    rule,
    types::{Answer, Ask, Reply},
};
use crate::{
    computer::{Content, ErrorCode, Fail, Response},
    door::bus::Bus,
    secret::server::Answers,
};

/// Which chat (its session) a job belongs to: "Always" lasts for the chat, a job for one turn. The newest 200.
static CHATS: LazyLock<Mutex<Vec<(String, String)>>> = LazyLock::new(Mutex::default);

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// The run `job` is a turn of the chat `session`.
pub(crate) fn belongs(job: &str, session: &str) {
    let mut all = lock(&CHATS);
    if all.iter().any(|(j, s)| j == job && s == session) {
        return;
    }
    all.retain(|(j, _)| j != job);
    if all.len() >= 200 {
        all.remove(0);
    }
    all.push((job.to_owned(), session.to_owned()));
}

fn chat_of(job: &str) -> String {
    lock(&CHATS).iter().find(|(j, _)| j == job).map_or_else(|| job.to_owned(), |(_, s)| s.clone())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Notice {
    Ask(Ask),
    Done(String),
}

struct Waiter {
    ask: Ask,
    tx: oneshot::Sender<Reply>,
}

pub(super) struct Gate {
    bus: Bus,
    notify: Box<dyn Fn(Notice) + Send + Sync>,
    timeout: Duration,
    read_timeout: Duration,
    seq: AtomicU64,
    waiting: Mutex<HashMap<String, Waiter>>,
    /// `(chat, what)` the person said "Always" to.
    always: Mutex<HashSet<(String, String)>>,
}

fn said(what: &Value) -> Response {
    Response { ok: true, content: vec![Content::Text { text: what.to_string() }], error: None }
}

fn verdict(allow: bool, why: &str) -> Response {
    said(&json!({ "allow": allow, "why": why }))
}

fn failed(code: ErrorCode, why: &str) -> Response {
    Response { ok: false, content: Vec::new(), error: Some(Fail { code, message: why.to_owned() }) }
}

impl Gate {
    pub(super) fn new(bus: Bus, notify: impl Fn(Notice) + Send + Sync + 'static) -> Arc<Self> {
        Self::with_timeout(bus, notify, TIMEOUT, READ_TIMEOUT)
    }

    pub(super) fn with_timeout(bus: Bus, notify: impl Fn(Notice) + Send + Sync + 'static, timeout: Duration, read_timeout: Duration) -> Arc<Self> {
        Arc::new(Self { bus, notify: Box::new(notify), timeout, read_timeout, seq: AtomicU64::new(0), waiting: Mutex::default(), always: Mutex::default() })
    }

    /// One question, from asking to the answer.
    pub(super) async fn call(&self, token: &str, tool: &str, args: &Value) -> Response {
        let Some((info, mut gone)) = self.bus.caller(token) else {
            return failed(ErrorCode::UnknownCaller, "this run is not one Kun started, or it has ended");
        };
        let (Some(name), TOOL) = (args["tool_name"].as_str(), tool) else {
            return failed(ErrorCode::BadArgs, "not a permission question");
        };
        let input = &args["input"];
        // A question or a plan is for the person every time: "Always" never covers one.
        let (questions, plan) = match name {
            QUESTION_TOOL => (Some(input.clone()), None),
            PLAN_TOOL => (None, Some(input["plan"].as_str().unwrap_or_default().to_owned())),
            _ => (None, None),
        };
        let read = questions.is_some() || plan.is_some();
        let always = if read { None } else { rule::always(name, input, args["cut"] == true) };
        let what = always.as_ref().map(|a| format!("{name}\n{a}"));
        if what.as_ref().is_some_and(|w| lock(&self.always).contains(&(chat_of(&info.job_id), w.clone()))) {
            return verdict(true, "");
        }
        let (is_question, is_plan) = (questions.is_some(), plan.is_some());
        let id = format!("p{}", self.seq.fetch_add(1, Ordering::Relaxed));
        let ask = Ask { id: id.clone(), job: info.job_id.clone(), tool: name.to_owned(), summary: crate::driver::tool_summary(input), detail: if read { String::new() } else { rule::detail(input) }, always, questions, plan };
        let (tx, rx) = oneshot::channel();
        lock(&self.waiting).insert(id.clone(), Waiter { ask: ask.clone(), tx });
        (self.notify)(Notice::Ask(ask));
        let answer = tokio::select! {
            r = tokio::time::timeout(if read { self.timeout.max(self.read_timeout) } else { self.timeout }, rx) => r.ok().and_then(Result::ok),
            // The channel closes when the run's record is dropped.
            _ = gone.changed() => None,
        };
        let left = lock(&self.waiting).remove(&id).is_some();
        if left {
            (self.notify)(Notice::Done(id));
        }
        match answer {
            Some(Reply::Step(Answer::Always)) => {
                // The session may have begun since the question was asked: file it under the chat as it is now.
                if let Some(what) = what {
                    lock(&self.always).insert((chat_of(&info.job_id), what));
                }
                verdict(true, "")
            }
            Some(Reply::Step(Answer::Allow)) if is_plan => said(&json!({ "allow": true, "plan": true })),
            Some(Reply::Step(Answer::Allow)) => verdict(true, ""),
            Some(Reply::Answers(answers)) => said(&json!({ "allow": true, "answers": answers })),
            Some(Reply::Change(note)) => verdict(false, &format!("The person read the plan and wants a change before anything runs: {note}\nRevise the plan and ask again.")),
            Some(Reply::Step(Answer::Deny)) if is_question => verdict(false, "The person closed the question without answering. Go on with the most sensible default and say which one you took."),
            Some(Reply::Step(Answer::Deny)) if is_plan => verdict(false, "The person did not accept this plan. Stop here and change nothing."),
            Some(Reply::Step(Answer::Deny)) => verdict(false, "The person said no to this step in Kun. Do not try it another way; go on without it or ask them."),
            None if is_plan => verdict(false, "Nobody has accepted the plan yet. Stop here and change nothing; the plan stays in the chat."),
            None => verdict(false, "Nobody answered in Kun, so this step was not allowed."),
        }
    }

    /// Every question still waiting (a card that mounts late asks for them).
    pub(super) fn open(&self) -> Vec<Ask> {
        let mut all: Vec<Ask> = lock(&self.waiting).values().map(|w| w.ask.clone()).collect();
        all.sort_by_key(|a| a.id[1..].parse::<u64>().unwrap_or(u64::MAX));
        all
    }

    /// The person's answer. False when the question is no longer open, or the answer is not one it takes.
    pub(super) fn answer(&self, id: &str, reply: Reply) -> bool {
        let mut waiting = lock(&self.waiting);
        let fits = waiting.get(id).is_some_and(|w| match &reply {
            Reply::Step(Answer::Allow) => w.ask.questions.is_none(),
            Reply::Step(Answer::Always) => w.ask.always.is_some(),
            Reply::Step(Answer::Deny) => true,
            Reply::Answers(a) => w.ask.questions.is_some() && !a.is_empty(),
            Reply::Change(_) => w.ask.plan.is_some(),
        });
        let Some(w) = fits.then(|| waiting.remove(id)).flatten() else { return false };
        drop(waiting);
        let sent = w.tx.send(reply).is_ok();
        (self.notify)(Notice::Done(id.to_owned()));
        sent
    }
}

impl Answers for Gate {
    async fn answers(&self, token: &str, tool: &str, args: &Value) -> Response {
        self.call(token, tool, args).await
    }
}

#[cfg(test)]
#[path = "gate_test.rs"]
mod tests;
