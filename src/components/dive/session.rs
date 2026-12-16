//! One request, start to finish: look, think, act, look again. The planner writes commands and each runs as it
//! arrives; the first one that fails, or that changes the screen a lot, ends the turn, because what was written after
//! it was written about a screen that is gone. The session has no rules about what is safe: those are in
//! `computer/review.rs`, on the other side of [`Hands`].

use std::time::Duration;

use serde_json::json;
use tokio::{
    sync::mpsc::unbounded_channel,
    time::{Instant, sleep},
};

use super::{
    act,
    brain::{Brain, Question},
    line::{Feed, LINES_MAX, Line},
    prompt::{Scene, items, turn},
    types::{Phase, Update},
};
use crate::computer::{Content, ErrorCode, Fail, Hands};

/// The most looks one request gets.
const TURNS_MAX: usize = 30;
/// Turns in a row in which nothing worked.
const FAILS_MAX: usize = 4;
/// How long an app may take to show its first window.
const OPEN_WAIT: Duration = Duration::from_secs(8);
/// What a window needs to redraw after an action.
const SETTLE: Duration = Duration::from_millis(120);

/// Hears every change. Must be quick.
pub(super) type Emit<'a> = &'a (dyn Fn(Update) + Send + Sync);

fn update(phase: Phase, text: impl Into<String>) -> Update {
    Update { phase, text: text.into() }
}

/// What a command led to.
enum Step {
    Next(String),
    /// The rest of the turn is about a screen that is gone.
    Again(String),
    End(Update),
}

pub(super) struct Session<'a> {
    hands: &'a Hands,
    emit: Emit<'a>,
    task: &'a str,
    /// The app Kun works in.
    app: Option<String>,
    allowed: Vec<String>,
    /// The next look takes a picture.
    picture: bool,
}

async fn halted(hands: &Hands) {
    while !hands.stopped() {
        sleep(Duration::from_millis(30)).await;
    }
}

impl<'a> Session<'a> {
    pub(super) const fn new(hands: &'a Hands, emit: Emit<'a>, task: &'a str) -> Self {
        Self { hands, emit, task, app: None, allowed: Vec::new(), picture: false }
    }

    /// Works on the task until it is done, stopped, declined or stuck. The last update is returned and not emitted.
    pub(super) async fn run(mut self, brain: &mut dyn Brain) -> Update {
        let (mut results, mut fails): (Vec<String>, usize) = (Vec::new(), 0);
        for n in 0..TURNS_MAX {
            let (scene, picture) = self.look().await;
            if self.hands.stopped() {
                return update(Phase::Stopped, "");
            }
            (self.emit)(update(Phase::Thinking, ""));
            let text = turn((n == 0).then_some(self.task), &scene, &results);
            let (worked, now) = match self.turn(brain, Question { text, picture }).await {
                Ok(t) => t,
                Err(end) => return end,
            };
            fails = if worked { 0 } else { fails + 1 };
            if fails >= FAILS_MAX {
                return update(Phase::Failed, now.last().cloned().unwrap_or_default());
            }
            results = now;
            sleep(SETTLE).await;
        }
        update(Phase::Failed, "too many steps")
    }

    /// One command that needs no planner, in the app the person has in front.
    pub(super) async fn instant(mut self, line: &Line) -> Update {
        if !matches!(line, Line::Open(_)) {
            let Some(front) = self.hands.front().await else { return update(Phase::Failed, "no app is in front") };
            if let Err(step) = self.allow(&front).await {
                return match step {
                    Step::End(end) => end,
                    Step::Next(t) | Step::Again(t) => update(Phase::Failed, t),
                };
            }
            self.app = Some(front);
        }
        match self.step(line).await {
            Ok(Step::End(end)) => end,
            Ok(_) => update(Phase::Done, act::say(line)),
            Err(why) => update(Phase::Failed, why),
        }
    }

    /// Asks the planner once and runs what it writes. `Err` ends the request. The flag says whether anything worked.
    async fn turn(&mut self, brain: &mut dyn Brain, q: Question) -> Result<(bool, Vec<String>), Update> {
        let (tx, mut rx) = unbounded_channel();
        let hands = self.hands;
        let mut asked = brain.ask(q, tx);
        let (mut feed, mut results, mut acted, mut open) = (Feed::default(), Vec::new(), 0, true);
        let (mut ended, mut drained) = (None, false);
        loop {
            let last = drained && ended.is_some();
            let lines = match (&mut ended, last) {
                (Some(Err(why)), true) => return Err(update(Phase::Failed, std::mem::take(why))),
                // Everything it wrote is read, and it ended well: only then does a last line without a line break count.
                (Some(Ok(())), true) => feed.finish().into_iter().collect(),
                _ => tokio::select! {
                    biased;
                    () = halted(hands) => return Err(update(Phase::Stopped, "")),
                    piece = rx.recv(), if !drained => {
                        drained = piece.is_none();
                        piece.map(|p| feed.push(&p)).unwrap_or_default()
                    }
                    end = &mut asked, if ended.is_none() => {
                        ended = Some(end);
                        continue;
                    }
                },
            };
            for line in lines {
                if !open {
                    break;
                }
                open = self.one(line, &mut acted, &mut results).await?;
            }
            if last {
                break;
            }
        }
        if results.is_empty() {
            results.push("You wrote no command. Write the next command, or done.".to_owned());
        }
        Ok((acted > 0, results))
    }

    /// Runs one line of a turn. `false`: ignore the rest of the turn.
    async fn one(&mut self, line: Result<Line, String>, acted: &mut usize, results: &mut Vec<String>) -> Result<bool, Update> {
        let line = match line {
            Ok(l) => l,
            Err(bad) => {
                results.push(format!("not a command: {bad}"));
                return Ok(false);
            }
        };
        match &line {
            Line::Say(t) => {
                (self.emit)(update(Phase::Acting, t.clone()));
                *acted += 1;
                return Ok(true);
            }
            // A "done" written together with the action it is about was written before anybody saw the result.
            Line::Done(_) if !results.is_empty() => {
                results.push("Look at the state now. If it shows the task is finished, write done; if not, go on.".to_owned());
                return Ok(false);
            }
            Line::Done(t) => return Err(update(Phase::Done, t.clone())),
            _ if results.len() >= LINES_MAX => {
                results.push("Only six commands a turn; the rest did not run.".to_owned());
                return Ok(false);
            }
            _ => {}
        }
        let said = act::say(&line);
        (self.emit)(update(Phase::Acting, said.clone()));
        match self.step(&line).await {
            Ok(Step::Next(t)) => {
                results.push(format!("{said}: {t}"));
                *acted += 1;
                Ok(true)
            }
            Ok(Step::Again(t)) => {
                results.push(format!("{said}: {t}"));
                *acted += 1;
                Ok(false)
            }
            Ok(Step::End(end)) => Err(end),
            Err(why) => {
                results.push(format!("{said}: failed: {why}"));
                Ok(false)
            }
        }
    }

    async fn step(&mut self, line: &Line) -> Result<Step, String> {
        match line {
            Line::Open(name) => return self.open(name).await,
            Line::Look if self.app.is_none() => return Err("open an app first".to_owned()),
            Line::Look => {
                self.picture = true;
                return Ok(Step::Again("here it is".to_owned()));
            }
            Line::Wait(ms) => {
                sleep(Duration::from_millis(u64::from(*ms))).await;
                return Ok(Step::Again("waited".to_owned()));
            }
            _ => {}
        }
        let app = self.app.as_deref().ok_or("open an app first")?;
        let Some((tool, args)) = act::call(line, app) else { return Err("that is not something to do in an app".to_owned()) };
        match self.hands.call(tool, args).await {
            Ok(_) => Ok(Step::Next("done".to_owned())),
            Err(f) => over(f),
        }
    }

    /// The person's yes to an app, asked once a request. `Err` is how the step ends.
    async fn allow(&mut self, name: &str) -> Result<(), Step> {
        if self.allowed.iter().any(|a| a == name) {
            return Ok(());
        }
        match self.hands.call("request_access", json!({ "apps": [name], "reason": self.task })).await {
            Ok(_) => {
                self.allowed.push(name.to_owned());
                Ok(())
            }
            Err(f) if f.code == ErrorCode::NotGranted => Err(Step::End(update(Phase::Declined, f.message))),
            Err(f) => Err(over(f).unwrap_or_else(|why| Step::Again(format!("failed: {why}")))),
        }
    }

    async fn open(&mut self, name: &str) -> Result<Step, String> {
        if let Err(step) = self.allow(name).await {
            return Ok(step);
        }
        if let Err(f) = self.hands.call("open_application", json!({ "app": name, "action_summary": format!("open {name}") })).await {
            return over(f);
        }
        self.app = Some(name.to_owned());
        let until = Instant::now() + OPEN_WAIT;
        while !self.hands.has_window(name).await {
            if self.hands.stopped() || Instant::now() >= until {
                return Ok(Step::Again("it is open but shows no window yet".to_owned()));
            }
            sleep(Duration::from_millis(150)).await;
        }
        Ok(Step::Again("done".to_owned()))
    }

    /// The state for the next turn. A picture goes along when the planner asked for one or the list says nothing.
    async fn look(&mut self) -> (Scene, Option<(String, String)>) {
        let Some(app) = self.app.clone() else {
            return (Scene { front: self.hands.front().await, ..Scene::default() }, None);
        };
        let mut scene = Scene { app: Some(app.clone()), ..Scene::default() };
        if !std::mem::take(&mut self.picture) {
            if let Ok(c) = self.hands.call("app_ax_find", json!({ "app": app })).await {
                scene.list = items(&text_of(&c));
            }
            if scene.list.lines().count() > 1 {
                return (scene, None);
            }
        }
        match self.hands.call("app_screenshot", json!({ "app": app })).await {
            Ok(c) => {
                scene.list = items(&text_of(&c));
                let picture = c.into_iter().find_map(|c| if let Content::Image { data, mime } = c { Some((data, mime)) } else { None });
                (scene, picture)
            }
            Err(f) => {
                scene.list = format!("(the window could not be read: {})", f.message);
                (scene, None)
            }
        }
    }
}

fn text_of(content: &[Content]) -> String {
    content.iter().filter_map(|c| if let Content::Text { text } = c { Some(text.as_str()) } else { None }).collect::<Vec<_>>().join("\n")
}

/// A failed call: the person's no and Stop end the request, the rest the planner may work around.
fn over(f: Fail) -> Result<Step, String> {
    match f.code {
        ErrorCode::Stopped => Ok(Step::End(update(Phase::Stopped, ""))),
        ErrorCode::Declined => Ok(Step::End(update(Phase::Declined, f.message))),
        _ => Err(f.message),
    }
}

#[cfg(test)]
#[path = "session_test.rs"]
mod tests;
