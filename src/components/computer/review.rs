//! The step before every action, whoever asked for it: is the run stopped, is this the same action over and over,
//! what is really there, and does the person have to say yes. After a yes it looks again: the answer was about what
//! the person saw, so if that changed while they read the question, nothing happens.

use std::time::Duration;

use super::{
    approver::Ask,
    backend::{AppInfo, BResult, Backend, BackendError, Button, Element, Target},
    exec::Executor,
    gate,
    halt::Halt,
    protocol::{ErrorCode, Fail},
    risk::{self, Verdict},
    scale::Pt,
};

/// The same press, text or menu item this many times in a row is the most a run gets.
const REPEAT_MAX: u8 = 3;
/// The most of a name or a text the question quotes.
const QUOTE_MAX: usize = 80;

/// Where an action goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Place {
    /// The real pointer and keyboard: the app must stay in front.
    Front,
    /// Keys and menus sent to an app in the background.
    App,
    /// One window of an app in the background.
    Window(u64),
}

impl Place {
    const fn window(self) -> Option<u64> {
        match self {
            Self::Window(w) => Some(w),
            Self::Front | Self::App => None,
        }
    }
}

/// An action about to happen.
#[derive(Debug, Clone)]
pub(super) enum Act {
    Press { target: Target, button: Button },
    Text { target: Target, text: String },
    Key(String),
    Menu(Vec<String>),
    Drop(Pt),
}

impl Act {
    /// What makes two actions the same one. Keys are left out: ten Tabs in a row are how a form is filled.
    fn signature(&self, app: &str, place: Place) -> Option<String> {
        (!matches!(self, Self::Key(_))).then(|| format!("{app} {place:?} {self:?}"))
    }

    /// What the person reads in the question.
    fn quote(&self, seen: &Seen) -> String {
        let name = || seen.element.as_ref().map(|e| e.title.clone()).unwrap_or_default();
        let text = match self {
            Self::Press { .. } | Self::Drop(_) => name(),
            Self::Text { text, .. } => text.clone(),
            Self::Key(k) => k.clone(),
            Self::Menu(path) => path.join(" > "),
        };
        let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
        if text.chars().count() > QUOTE_MAX { text.chars().take(QUOTE_MAX).chain(['…']).collect() } else { text }
    }
}

/// What was there when the action was judged.
#[derive(Debug, Clone, PartialEq, Default)]
struct Seen {
    element: Option<Element>,
    /// Only for a paste.
    clipboard: Option<String>,
}

impl Seen {
    /// The same thing to a person: a window may have moved, the name and the kind may not have changed.
    fn same(&self, now: &Self) -> bool {
        let id = |s: &Self| s.element.as_ref().map(|e| (e.role.clone(), e.subrole.clone(), e.title.clone(), e.is_password));
        id(self) == id(now) && self.clipboard == now.clipboard
    }
}

/// Reads what an action would land on. A place that cannot be read is `None`, which the rules treat as unknown.
fn look(b: &dyn Backend, app: &str, window: Option<u64>, act: &Act) -> Seen {
    let at = |target: Target| b.look(app, window, target).ok().flatten();
    match act {
        Act::Press { target, .. } | Act::Text { target, .. } => Seen { element: at(*target), clipboard: None },
        Act::Drop(p) => Seen { element: at(Target::Point(*p)), clipboard: None },
        Act::Key(k) => Seen { element: at(Target::Focused), clipboard: risk::is_paste(k).then(|| b.clipboard_read().ok()).flatten() },
        Act::Menu(path) => Seen { element: None, clipboard: risk::is_paste_item(path).then(|| b.clipboard_read().unwrap_or_default()) },
    }
}

fn judge(act: &Act, seen: &Seen) -> Verdict {
    let e = seen.element.as_ref();
    match act {
        Act::Press { button, .. } => risk::press(e, *button),
        Act::Text { text, .. } => risk::typed(text, e),
        Act::Key(k) => risk::chord(k, e, seen.clipboard.as_deref()),
        Act::Menu(path) => risk::menu(path, seen.clipboard.as_deref()),
        Act::Drop(_) => risk::drop_on(e),
    }
}

pub(super) fn stopped() -> Fail {
    Fail::new(ErrorCode::Stopped, "the person stopped this run; do nothing more and say that you stopped")
}

fn changed() -> Fail {
    Fail::new(ErrorCode::ScreenChanged, "the screen changed while the person was deciding, so nothing was done; look again before you go on")
}

async fn halted(halt: &Halt) {
    while !halt.stopped() {
        tokio::time::sleep(Duration::from_millis(40)).await;
    }
}

impl Executor {
    /// Runs an action on the OS for a run that is not stopped. The OS code sees the flag too and ends in the middle.
    pub(super) async fn act<T: Send + 'static>(&self, token: &str, f: impl FnOnce(&dyn Backend) -> BResult<T> + Send + 'static) -> Result<T, Fail> {
        let halt = self.with(token, |s| s.halt.clone());
        let inner = halt.clone();
        if halt.stopped() {
            return Err(stopped());
        }
        let done = self.be(move |b| inner.scope(|| if inner.stopped() { Err(BackendError::Stopped) } else { f(b) })).await;
        if halt.stopped() { Err(stopped()) } else { done }
    }

    /// Whether the action may go on. For `Place::Front`, `app` is the app in front.
    ///
    /// # Errors
    /// `stopped`, `repeated`, `refused`, `declined` or `screen_changed`.
    pub(super) async fn review(&self, token: &str, app: &AppInfo, place: Place, act: &Act) -> Result<(), Fail> {
        let sig = act.signature(&app.id, place);
        let (halt, times, provider) = self.with(token, |s| (s.halt.clone(), s.count(sig), s.provider.clone()));
        if halt.stopped() {
            return Err(stopped());
        }
        if times > REPEAT_MAX {
            return Err(Fail::new(ErrorCode::Repeated, "that is the same action again and again; look at the screen and try something else, or say what is in the way"));
        }
        let seen = self.seen(app, place, act).await?;
        let reason = match judge(act, &seen) {
            Verdict::Go => return Ok(()),
            Verdict::Never(why) => return Err(Fail::new(ErrorCode::Refused, why)),
            Verdict::Ask(reason) => reason,
        };
        let ask = Ask::Action { app: app.clone(), reason, quote: act.quote(&seen), provider };
        tokio::select! {
            biased;
            () = halted(&halt) => return Err(stopped()),
            said = self.approver.decide(ask) => said.map_err(|why| Fail::new(ErrorCode::Declined, format!("not done: it {}, and {why}", reason.phrase())))?,
        }
        self.still_there(token, app, place).await?;
        let now = self.seen(app, place, act).await?;
        if halt.stopped() {
            return Err(stopped());
        }
        if seen.same(&now) { Ok(()) } else { Err(changed()) }
    }

    async fn seen(&self, app: &AppInfo, place: Place, act: &Act) -> Result<Seen, Fail> {
        let (id, act) = (app.id.clone(), act.clone());
        self.be(move |b| Ok(look(b, &id, place.window(), &act))).await
    }

    /// The run is still going, and the place it was asked about is still the place.
    async fn still_there(&self, token: &str, app: &AppInfo, place: Place) -> Result<(), Fail> {
        if !self.alive(token) {
            return Err(stopped());
        }
        let id = app.id.clone();
        let there = match place {
            Place::App => true,
            Place::Window(w) => self.be(move |b| b.list_windows(&id)).await?.iter().any(|x| x.id == w),
            Place::Front => {
                let front = self.be(|b| b.frontmost_app()).await?;
                self.with(token, |s| gate::check_frontmost(s, front.as_ref()))?;
                front.is_some_and(|f| f.id == id)
            }
        };
        if there { Ok(()) } else { Err(changed()) }
    }
}

#[cfg(test)]
#[path = "review_test.rs"]
mod tests;
