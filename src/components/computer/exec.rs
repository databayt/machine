//! The executor: the app's side of every call. It checks the token against the run record the app keeps,
//! applies the gate, and only then touches the backend. The proxy's words are never believed: not the
//! token's owner, not the app named, not the window.

use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{SystemTime, UNIX_EPOCH},
};

use serde_json::json;

use super::{
    approver::{Approver, Ask},
    args::Args,
    backend::{AppInfo, BResult, Backend, Button},
    config::ACTIVITY_MAX,
    gate::{self, Session},
    protocol::{Content, ErrorCode, Fail, Request, Response},
    tools::{self, Tier},
    types::{Activity, ComputerStatus, SessionView},
};
use crate::door::bus::Bus;

/// A failure that may carry what a batch had produced before it stopped.
pub(super) struct Partial {
    pub(super) content: Vec<Content>,
    pub(super) fail: Fail,
}

impl From<Fail> for Partial {
    fn from(fail: Fail) -> Self {
        Self { content: Vec::new(), fail }
    }
}

pub(super) type Done = Result<Vec<Content>, Partial>;
/// One action's result.
pub(super) type Step = Result<Vec<Content>, Fail>;

type Sink = Box<dyn Fn(&Activity) + Send + Sync>;

pub(super) struct Executor {
    bus: Bus,
    pub(super) backend: Arc<dyn Backend>,
    pub(super) approver: Arc<dyn Approver>,
    sessions: Mutex<HashMap<String, Session>>,
    log: Mutex<VecDeque<Activity>>,
    sink: Sink,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

pub(super) fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

impl Executor {
    /// `sink` hears every mutating call (the app emits `computer://activity` from it).
    pub(super) fn new(bus: Bus, backend: Arc<dyn Backend>, approver: Arc<dyn Approver>, sink: impl Fn(&Activity) + Send + Sync + 'static) -> Arc<Self> {
        Arc::new(Self { bus, backend, approver, sessions: Mutex::new(HashMap::new()), log: Mutex::new(VecDeque::new()), sink: Box::new(sink) })
    }

    /// Reads or changes one run's session, briefly. Never held across an await or a backend call.
    pub(super) fn with<R>(&self, token: &str, f: impl FnOnce(&mut Session) -> R) -> R {
        f(lock(&self.sessions).entry(token.to_owned()).or_default())
    }

    /// Runs a backend call on the blocking pool (the OS calls block and some are thread-affine).
    pub(super) async fn be<T: Send + 'static>(&self, f: impl FnOnce(&dyn Backend) -> BResult<T> + Send + 'static) -> Result<T, Fail> {
        let backend = Arc::clone(&self.backend);
        match tokio::task::spawn_blocking(move || f(&*backend)).await {
            Ok(r) => r.map_err(Fail::from),
            Err(e) => Err(Fail::new(ErrorCode::Failed, format!("the OS call did not finish: {e}"))),
        }
    }

    /// The activity log, oldest first.
    #[must_use]
    pub(super) fn activity(&self) -> Vec<Activity> {
        lock(&self.log).iter().cloned().collect()
    }

    /// Stops every run for good (the Stop button, Esc twice): what is going on ends in the middle, nothing more
    /// happens, and a mouse button a run held is let go. Returns how many were running.
    pub(super) fn stop_all(&self) -> usize {
        let (mut stopped, mut held) = (0, false);
        for s in lock(&self.sessions).values_mut().filter(|s| !s.halt.stopped()) {
            s.halt.stop();
            s.full_control = false;
            held |= std::mem::take(&mut s.button_down);
            stopped += 1;
        }
        if held {
            self.let_go();
        }
        stopped
    }

    /// Releases the left button. Harmless when it is up already.
    pub(super) fn let_go(&self) {
        if let Err(e) = self.backend.pointer_button(Button::Left, false) {
            tracing::warn!("computer: could not release the mouse button: {e}");
        }
    }

    pub(super) fn alive(&self, token: &str) -> bool {
        self.bus.caller(token).is_some()
    }

    /// The OS grants and the runs that have asked for access.
    pub(super) fn status(&self) -> ComputerStatus {
        self.sweep();
        let permissions = self.backend.permissions();
        let sessions = lock(&self.sessions)
            .values()
            .map(|s| SessionView {
                provider: s.provider.clone(),
                apps: s.apps.iter().map(|a| a.name.clone()).collect(),
                full_control: s.full_control,
                clipboard_read: s.clipboard_read,
                clipboard_write: s.clipboard_write,
                system_combos: s.system_combos,
            })
            .collect();
        ComputerStatus { permissions, sessions }
    }

    /// A run that has ended takes its session with it.
    fn sweep(&self) {
        let mut held = false;
        lock(&self.sessions).retain(|t, s| {
            let alive = self.alive(t);
            held |= !alive && s.button_down;
            alive
        });
        if held {
            self.let_go();
        }
    }

    fn record(&self, provider: &str, tool: &str, summary: &str, error: Option<ErrorCode>) {
        let a = Activity { at: now_ms(), provider: provider.to_owned(), tool: tool.to_owned(), summary: summary.to_owned(), ok: error.is_none(), error };
        {
            let mut log = lock(&self.log);
            if log.len() >= ACTIVITY_MAX {
                log.pop_front();
            }
            log.push_back(a.clone());
        }
        (self.sink)(&a);
    }

    /// One call, start to finish.
    pub(super) async fn handle(&self, req: Request) -> Response {
        let Some((info, _gone)) = self.bus.caller(&req.token) else {
            return Response::failure(Vec::new(), Fail::new(ErrorCode::UnknownCaller, "this run is not one Kun started (or it has ended); computer use is only for runs started from Kun"));
        };
        self.sweep();
        let token = req.token.as_str();
        self.with(token, |s| {
            if s.provider.is_empty() {
                s.provider.clone_from(&info.provider_label);
            }
        });
        match self.run(token, &info.provider_label, &req).await {
            Ok(content) => Response::success(content),
            Err(p) => Response::failure(p.content, p.fail),
        }
    }

    async fn run(&self, token: &str, provider: &str, req: &Request) -> Done {
        let spec = tools::find(&req.tool).ok_or_else(|| Fail::bad(format!("unknown tool {}", req.tool)))?;
        let args = Args::of(&req.args)?;
        self.with(token, |s| gate::check_tier(s, spec.name, spec.tier))?;
        let summary = if spec.mutating {
            match args.opt_str("action_summary")?.map(str::trim) {
                Some(s) if !s.is_empty() => s.to_owned(),
                _ => return Err(Fail::bad("action_summary is required: one short sentence saying what this does and why").into()),
            }
        } else {
            String::new()
        };
        let done = self.dispatch(token, spec.name, spec.tier, &args).await;
        if spec.mutating {
            self.record(provider, spec.name, &summary, done.as_ref().err().map(|p| p.fail.code));
        }
        done
    }

    async fn dispatch(&self, token: &str, name: &str, tier: Tier, args: &Args) -> Done {
        match (tier, name) {
            (Tier::Gate, "request_access") => self.request_access(token, args).await.map_err(Into::into),
            (Tier::Gate, "request_full_control") => self.request_full_control(token, args).await.map_err(Into::into),
            (Tier::Gate, "release_full_control") => {
                self.with(token, |s| s.full_control = false);
                Ok(vec![Content::text("Full control released.")])
            }
            (Tier::Gate, _) => Ok(self.with(token, |s| vec![Content::text(granted_text(s))])),
            (Tier::Full, "computer_batch") => self.full_batch(token, args).await,
            (Tier::Full, _) => self.full(token, name, args).await.map_err(Into::into),
            (Tier::Background, "app_batch") => self.app_batch(token, args).await,
            (Tier::Background, _) => self.app(token, name, args).await.map_err(Into::into),
            (Tier::Misc, _) => self.misc(token, name, args).await.map_err(Into::into),
        }
    }

    async fn request_access(&self, token: &str, args: &Args) -> Step {
        let (names, reason) = (args.strings("apps")?, args.str("reason")?.to_owned());
        let (read, write, combos) = (args.flag("clipboardRead")?, args.flag("clipboardWrite")?, args.flag("systemKeyCombos")?);
        let perms = self.backend.permissions();
        if !perms.accessibility || !perms.screen_recording {
            let missing = if perms.accessibility { "Screen Recording" } else if perms.screen_recording { "Accessibility" } else { "Accessibility and Screen Recording" };
            return Err(Fail::new(ErrorCode::PermissionDenied, format!("Kun needs {missing} turned on in the computer's privacy settings first. {}", perms.notes.join(" "))));
        }
        let mut apps: Vec<AppInfo> = Vec::new();
        for n in names {
            let q = n.clone();
            let app = self.be(move |b| b.resolve_app(&q)).await?;
            if app.is_self {
                return Err(Fail::bad("Kun itself cannot be controlled"));
            }
            apps.push(app);
        }
        let provider = self.with(token, |s| s.provider.clone());
        let ask = Ask::Access { apps: apps.clone(), reason, clipboard_read: read, clipboard_write: write, system_combos: combos, provider };
        self.approver.decide(ask).await.map_err(|why| Fail::new(ErrorCode::NotGranted, why))?;
        let list = apps.iter().map(|a| a.name.clone()).collect::<Vec<_>>().join(", ");
        self.with(token, |s| {
            s.grant(&apps);
            s.clipboard_read |= read;
            s.clipboard_write |= write;
            s.system_combos |= combos;
        });
        Ok(vec![Content::text(format!("Allowed: {list}."))])
    }

    async fn request_full_control(&self, token: &str, args: &Args) -> Step {
        let reason = args.opt_str("reason")?.unwrap_or("to use the whole screen").to_owned();
        let provider = self.with(token, |s| s.provider.clone());
        self.approver.decide(Ask::FullControl { reason, provider }).await.map_err(|why| Fail::new(ErrorCode::NotGranted, why))?;
        self.with(token, |s| s.full_control = true);
        Ok(vec![Content::text("Full control granted. Press Esc twice, or the Stop button in Kun, to take it back.")])
    }

    async fn misc(&self, token: &str, name: &str, args: &Args) -> Step {
        match name {
            "open_application" => {
                let app = self.granted_app(token, args).await?;
                self.act(token, move |b| b.open_app(&app)).await?;
                Ok(vec![Content::text("Opened.")])
            }
            "read_clipboard" => {
                if !self.with(token, |s| s.clipboard_read) {
                    return Err(Fail::new(ErrorCode::NotGranted, "clipboard reading was not allowed: ask with request_access(clipboardRead: true)"));
                }
                Ok(vec![Content::text(self.be(|b| b.clipboard_read()).await?)])
            }
            _ => {
                if !self.with(token, |s| s.clipboard_write) {
                    return Err(Fail::new(ErrorCode::NotGranted, "clipboard writing was not allowed: ask with request_access(clipboardWrite: true)"));
                }
                let text = args.str("text")?.to_owned();
                self.act(token, move |b| b.clipboard_write(&text)).await?;
                Ok(vec![Content::text("Copied.")])
            }
        }
    }

    /// The app named in `app`, resolved by the backend and checked against the grant.
    pub(super) async fn granted_app(&self, token: &str, args: &Args) -> Result<AppInfo, Fail> {
        let q = args.str("app")?.to_owned();
        let app = self.be(move |b| b.resolve_app(&q)).await?;
        if app.is_self {
            return Err(Fail::bad("Kun itself cannot be controlled"));
        }
        self.with(token, |s| gate::check_app(s, &app))?;
        Ok(app)
    }
}

fn granted_text(s: &Session) -> String {
    json!({
        "apps": s.apps.iter().map(|a| json!({ "id": a.id, "name": a.name })).collect::<Vec<_>>(),
        "clipboardRead": s.clipboard_read,
        "clipboardWrite": s.clipboard_write,
        "systemKeyCombos": s.system_combos,
        "fullControl": s.full_control,
    })
    .to_string()
}
