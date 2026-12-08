//! bus — the chat bus behind the door: an agent asks another agent, a picture seat or the chat itself.
//!
//! Contract (frozen, shared with kun): `fixtures/bus.json`. A request names a `target` (`agent:codex`,
//! `image:gemini`, `chat`), a `mode` (`review` by default, `work`) and `from`: the `KUN_BUS_RUN` token the app
//! put in the environment of the agent process that sends it.
//!
//! **The app decides from its own record, never from the request.** Every code-agent process the chat starts
//! is registered under a fresh random token ([`Bus::attach`]); the record holds its chat run, data class,
//! permission mode, driver, folder and depth. A request's `from` is looked up there; a `depth`, `private` or
//! `cwd` field in a request is never read. A token is never logged, never put in an event, a file or an error.
//! The record is removed when the process ends, whatever the way ([`RunGuard`]), and that cancels the runs
//! the process asked for (they are killed and answered `interrupted`).
//!
//! Rules ([`judge`]): no known caller, no request; private work stays on Claude (own sign-in); one hop; a call
//! is a read-only review unless `work` is asked for, and a caller in plan mode cannot ask for it; Hermes has no
//! read-only mode; a profile that fixes the agent fixes who may be called. At most two agent runs and one
//! picture at a time in the whole app.

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{Arc, LazyLock, Mutex, PoisonError},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{Emitter as _, Runtime};
use tokio::{io::AsyncWriteExt as _, process::Command, sync::{oneshot, watch}};
use ts_rs::TS;

use super::{Reply, finish, valid_id, write_out};
use crate::{
    brain::Brain,
    driver::{self, DriverKind, Event, Job, PermissionMode, Unavailable},
};

/// The environment name of a run's token.
pub const BUS_ENV: &str = "KUN_BUS_RUN";
/// Agent runs at once, in the whole app.
pub const MAX_AGENT_RUNS: usize = 2;
/// How long one agent run may take.
pub const AGENT_SECS: u32 = 15 * 60;
/// How long one picture may take.
pub const IMAGE_LIMIT: Duration = Duration::from_mins(10);
/// The longest answer text a reply carries.
pub const REPLY_MAX: usize = 64 * 1024;
/// The longest text of a `bus://result` event.
pub const EVENT_TEXT_MAX: usize = 16 * 1024;
/// The largest picture `bus_picture` reads.
pub const PICTURE_MAX: u64 = 12 * 1024 * 1024;
/// The event name the chat listens to.
pub const EVENT: &str = "bus://result";
/// The picture seats and ratios, the same lists as kun's `scripts/bus/image.mjs`.
pub const IMAGE_SEATS: [&str; 2] = ["gemini", "chatgpt"];
pub const RATIOS: [&str; 8] = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"];
/// The agents the bus can call, with the name `targets.json` gives them.
pub const AGENTS: [(DriverKind, &str); 5] = [
    (DriverKind::Claude, "Claude Code"),
    (DriverKind::Codex, "Codex"),
    (DriverKind::Agy, "Antigravity"),
    (DriverKind::Opencode, "opencode"),
    (DriverKind::Hermes, "Hermes"),
];

// ----------------------------------------------------------------------------- types

/// What a bus request came to, as the chat shows it (`bus://result`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "door/types.ts")]
pub enum BusKind {
    /// An agent's note to the chat: it only displays.
    Post,
    /// Another agent's answer to a request.
    Answer,
    /// A picture an image seat made.
    Image,
}

/// The payload of the `bus://result` event.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "door/types.ts")]
pub struct BusResult {
    /// The chat run the request came from (a child's post maps to the root chat run).
    pub job_id: String,
    pub kind: BusKind,
    /// The driver, seat or image seat id it came from.
    pub from: String,
    pub title: String,
    pub text: String,
    pub files: Vec<String>,
    pub ok: bool,
    pub private: bool,
}

/// What `bus_image` returns for the person's own /image.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "door/types.ts")]
pub struct BusImage {
    pub ok: bool,
    pub file: Option<String>,
    pub seat: String,
    pub error: Option<String>,
}

/// What a request asks for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Target {
    Agent(DriverKind),
    Image(String),
    /// A post to the chat.
    Chat,
    /// A web seat (a request without `target`).
    Seat,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Review,
    Work,
}

/// A bus request as the client wrote it (`target` present).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BusRequest {
    pub id: String,
    pub target: Target,
    pub prompt: String,
    pub mode: Mode,
    pub from: Option<String>,
    pub title: String,
    pub ratio: Option<String>,
}

#[derive(Deserialize)]
struct Raw {
    id: String,
    target: String,
    #[serde(default)]
    prompt: String,
    #[serde(default)]
    mode: Option<String>,
    #[serde(default)]
    from: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    ratio: Option<String>,
}

/// The id of an agent as `targets.json` and `agent:<id>` name it.
#[must_use]
pub fn agent_id(kind: DriverKind) -> &'static str {
    match kind {
        DriverKind::Claude => "claude",
        DriverKind::Codex => "codex",
        DriverKind::Agy => "agy",
        DriverKind::Opencode => "opencode",
        DriverKind::Hermes => "hermes",
        DriverKind::Free => "free",
        DriverKind::Web => "web",
    }
}

fn agent_name(kind: DriverKind) -> &'static str {
    AGENTS.iter().find(|(k, _)| *k == kind).map_or(agent_id(kind), |(_, n)| n)
}

/// Whether a request file is a bus request (it names a `target`) and not a seat request.
#[must_use]
pub fn is_bus_text(text: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(text).is_ok_and(|v| v.get("target").is_some())
}

/// Reads a bus request: the file name gives the id and the body must agree; the target must be one of the
/// five agents, one of the picture seats or `chat`; the prompt must be there and not too large.
///
/// # Errors
/// The reason, as the client reads it in `error`.
pub fn parse_bus(stem: &str, text: &str) -> Result<BusRequest, String> {
    if !valid_id(stem) {
        return Err("bad request id".to_owned());
    }
    let raw: Raw = serde_json::from_str(text).map_err(|e| format!("unreadable request: {e}"))?;
    if raw.id != stem {
        return Err("the request id does not match its file name".to_owned());
    }
    let target = match raw.target.split_once(':') {
        None if raw.target == "chat" => Target::Chat,
        Some(("agent", id)) => AGENTS.iter().find(|(k, _)| agent_id(*k) == id).map(|(k, _)| Target::Agent(*k)).ok_or_else(|| format!("unknown agent `{}`", id.chars().take(32).collect::<String>()))?,
        Some(("image", seat)) if IMAGE_SEATS.contains(&seat) => Target::Image(seat.to_owned()),
        Some(("image", seat)) => return Err(format!("unknown picture seat `{}`", seat.chars().take(32).collect::<String>())),
        _ => return Err("unknown target: use agent:<id>, image:<seat> or chat".to_owned()),
    };
    if raw.prompt.trim().is_empty() {
        return Err("the prompt is empty".to_owned());
    }
    if raw.prompt.len() > crate::web::MAX_PROMPT_BYTES {
        return Err(format!("the prompt is larger than {} bytes", crate::web::MAX_PROMPT_BYTES));
    }
    let mode = match raw.mode.as_deref() {
        None | Some("review") => Mode::Review,
        Some("work") => Mode::Work,
        Some(_) => return Err("unknown mode: use review or work".to_owned()),
    };
    if let Some(r) = raw.ratio.as_deref()
        && !RATIOS.contains(&r)
    {
        return Err(format!("unknown ratio `{}`", r.chars().take(12).collect::<String>()));
    }
    Ok(BusRequest { id: raw.id, target, prompt: raw.prompt, mode, from: raw.from.filter(|f| !f.is_empty()), title: clean_title(raw.title.as_deref().unwrap_or_default()), ratio: raw.ratio })
}

/// A title for the chat: one line, no control characters, at most 120 characters.
#[must_use]
pub fn clean_title(raw: &str) -> String {
    raw.split(|c: char| c.is_control() || c.is_whitespace()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ").chars().take(120).collect()
}

/// `text` cut to at most `max` bytes on a character boundary.
#[must_use]
pub fn cap(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_owned();
    }
    let mut end = max;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_owned()
}

// ----------------------------------------------------------------------------- rules

/// What the app knows about one run it started. Never read from a request.
#[derive(Debug, Clone)]
pub struct RunRecord {
    /// The run's own job id.
    pub job_id: String,
    /// The chat run at the root: its own for a chat run, the caller's for a child.
    pub root_job: String,
    pub private: bool,
    pub mode: PermissionMode,
    pub driver: DriverKind,
    /// The route the chat run was configured on (a private run needs the person's own Claude).
    pub route: Brain,
    /// The agent a profile fixes, when it does.
    pub locked: Option<DriverKind>,
    pub cwd: String,
    /// The profile workspace's settings file (its deny rules), when the run works there: a called Claude gets it too.
    pub settings: Option<String>,
    /// 0 for a chat run, 1 for a run the bus started.
    pub depth: u8,
}

/// What the chat knows about a run before it starts (the part a run record cannot read from the job).
#[derive(Debug, Clone)]
pub struct CallerCtx {
    pub private: bool,
    pub locked: Option<DriverKind>,
    pub route: Brain,
    pub root_job: String,
    /// The profile workspace: its folder and its settings file. It counts for a run that works in that folder (a
    /// fallback agent may, when the first attempt was in a repo's clone).
    pub workspace: Option<(String, String)>,
}

fn refused(why: &str) -> String {
    format!("refused: {why}")
}

/// Whether `rec` may make a request for `target` in `mode`. Pure: the whole rule table.
///
/// # Errors
/// A `refused:` sentence when a rule says no.
pub fn judge(rec: Option<&RunRecord>, target: &Target, mode: Mode) -> Result<(), String> {
    let Some(rec) = rec else {
        return Err(refused("no run behind this request (Kun Machine did not start it, or it has ended)"));
    };
    match target {
        Target::Chat => Ok(()),
        Target::Seat | Target::Image(_) => {
            if rec.private {
                return Err(refused("this is private work, so it stays on Claude"));
            }
            Ok(())
        }
        Target::Agent(kind) => {
            if rec.depth >= 1 {
                return Err(refused("an agent that was called cannot call another agent"));
            }
            if rec.private && (*kind != DriverKind::Claude || !crate::chat::private_allowed(DriverKind::Claude, rec.route, false)) {
                return Err(refused("this is private work, so it stays on Claude"));
            }
            if let Some(locked) = rec.locked
                && locked != *kind
            {
                return Err(refused(&format!("this computer's profile fixes {}, so only {} may be called", agent_id(locked), agent_id(locked))));
            }
            match (mode, *kind) {
                (Mode::Work, _) if rec.mode != PermissionMode::Auto => Err(refused("a run in plan mode cannot ask another agent to work")),
                (Mode::Review, DriverKind::Hermes) => Err(refused("hermes has no read-only mode: ask it for mode work")),
                _ => Ok(()),
            }
        }
    }
}

// ----------------------------------------------------------------------------- the registry

type Sink = Arc<dyn Fn(BusResult) + Send + Sync>;

struct Entry {
    rec: RunRecord,
    /// Dropped with the record: every run that subscribed sees it close and stops.
    gone: watch::Sender<()>,
}

#[derive(Default)]
struct Limits {
    agents: usize,
    images: usize,
}

#[derive(Default)]
struct Inner {
    runs: Mutex<HashMap<String, Entry>>,
    limits: Mutex<Limits>,
    sink: Mutex<Option<Sink>>,
    pictures: Mutex<HashMap<String, oneshot::Sender<()>>>,
}

fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The registry, the two limits and the way to the chat. One for the app; a test makes its own.
#[derive(Clone, Default)]
pub struct Bus(Arc<Inner>);

static GLOBAL: LazyLock<Bus> = LazyLock::new(Bus::default);

/// The app's bus.
#[must_use]
pub fn global() -> &'static Bus {
    &GLOBAL
}

/// A registered run. Dropping it (the process ended, stopped or failed) removes the token and cancels the
/// runs it asked for. Not `Debug`: the token must never reach a log.
pub struct RunGuard {
    bus: Bus,
    token: String,
}

impl RunGuard {
    /// The token for the process's environment.
    #[must_use]
    pub fn token(&self) -> &str {
        &self.token
    }
}

impl Drop for RunGuard {
    fn drop(&mut self) {
        locked(&self.bus.0.runs).remove(&self.token);
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Slot {
    Agent,
    Image,
}

/// One of the limited slots; freed on drop.
struct Permit {
    bus: Bus,
    slot: Slot,
}

impl Drop for Permit {
    fn drop(&mut self) {
        let mut l = locked(&self.bus.0.limits);
        match self.slot {
            Slot::Agent => l.agents = l.agents.saturating_sub(1),
            Slot::Image => l.images = l.images.saturating_sub(1),
        }
    }
}

/// 128 random bits as lowercase hex (never a word the driver's checks read as a model name).
fn new_token() -> Option<String> {
    use std::fmt::Write as _;
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).ok()?;
    Some(bytes.iter().fold(String::with_capacity(32), |mut s, b| {
        let _ = write!(s, "{b:02x}");
        s
    }))
}

impl Bus {
    /// Registers a run and returns the guard that holds its token.
    #[must_use]
    pub fn register(&self, rec: RunRecord) -> Option<RunGuard> {
        let token = new_token()?;
        let (tx, _rx) = watch::channel(());
        locked(&self.0.runs).insert(token.clone(), Entry { rec, gone: tx });
        Some(RunGuard { bus: self.clone(), token })
    }

    /// The record behind a token, and a receiver that closes when the run ends.
    fn lookup(&self, token: &str) -> Option<(RunRecord, watch::Receiver<()>)> {
        locked(&self.0.runs).get(token).map(|e| (e.rec.clone(), e.gone.subscribe()))
    }

    /// How many runs are registered (tests).
    #[must_use]
    pub fn registered(&self) -> usize {
        locked(&self.0.runs).len()
    }

    /// Registers a chat run's process and returns the job to spawn, with its token in the environment. A web
    /// seat is not a process: it is returned as it is.
    #[must_use]
    pub fn attach(&self, job: &Job, ctx: &CallerCtx) -> (Job, Option<RunGuard>) {
        if job.driver == DriverKind::Web {
            return (job.clone(), None);
        }
        let rec = RunRecord {
            job_id: job.job_id.clone(),
            root_job: ctx.root_job.clone(),
            private: ctx.private,
            mode: job.permission_mode,
            driver: job.driver,
            route: ctx.route,
            locked: ctx.locked,
            cwd: job.cwd.clone(),
            settings: ctx.workspace.as_ref().filter(|(dir, _)| *dir == job.cwd).map(|(_, file)| file.clone()),
            depth: 0,
        };
        let Some(guard) = self.register(rec) else {
            return (job.clone(), None);
        };
        let mut job = job.clone();
        job.env.push((BUS_ENV.to_owned(), guard.token().to_owned()));
        (job, Some(guard))
    }

    /// Where results for the chat go: the app's event. Set once at start.
    pub fn set_sink(&self, sink: impl Fn(BusResult) + Send + Sync + 'static) {
        *locked(&self.0.sink) = Some(Arc::new(sink));
    }

    /// Sets the sink to an app's `bus://result` event.
    pub fn set_app<R: Runtime>(&self, app: &tauri::AppHandle<R>) {
        let app = app.clone();
        self.set_sink(move |r| {
            if let Err(e) = app.emit(EVENT, r) {
                tracing::debug!("bus: could not emit a result: {e}");
            }
        });
    }

    fn emit(&self, mut r: BusResult) -> bool {
        r.text = cap(&r.text, EVENT_TEXT_MAX);
        let sink = locked(&self.0.sink).clone();
        sink.is_some_and(|s| {
            s(r);
            true
        })
    }

    fn take(&self, slot: Slot) -> Result<Permit, String> {
        let mut l = locked(&self.0.limits);
        let (used, max, what) = match slot {
            Slot::Agent => (&mut l.agents, MAX_AGENT_RUNS, "two agent runs are going already"),
            Slot::Image => (&mut l.images, 1, "a picture is being made already"),
        };
        if *used >= max {
            return Err(format!("busy: {what}; try again later"));
        }
        *used += 1;
        drop(l);
        Ok(Permit { bus: self.clone(), slot })
    }
}

// ----------------------------------------------------------------------------- what runs things

/// A picture to make.
#[derive(Debug, Clone)]
pub struct ImageJob {
    pub seat: String,
    pub ratio: Option<String>,
    pub prompt: String,
    pub out: PathBuf,
}

/// How a picture run ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImageOutcome {
    pub file: Option<PathBuf>,
    pub error: Option<String>,
}

impl ImageOutcome {
    fn failed(error: impl Into<String>) -> Self {
        Self { file: None, error: Some(error.into()) }
    }
}

/// What starts an agent and a picture: the real processes in the app, a stand-in in tests.
pub trait Runner: Send + Sync + 'static {
    /// Whether the agent is installed here.
    fn available(&self, kind: DriverKind) -> bool;
    /// Whether pictures can be made here (macOS, kun's script, node).
    fn images_ready(&self) -> bool;
    /// Why an installed agent cannot answer now (`login: …` or `limit: …`); `None` when it is ready or nothing is known.
    fn blocked(&self, _kind: DriverKind) -> Option<String> {
        None
    }
    /// Why a picture seat cannot draw now; `None` when it is ready or nothing is known.
    fn image_blocked(&self, _seat: &str) -> Option<String> {
        None
    }
    /// The folder pictures go under (`<machine dir>/bus/image`).
    fn image_root(&self) -> Option<PathBuf>;
    fn agent(&self, job: &Job) -> impl std::future::Future<Output = Vec<Event>> + Send;
    fn image(&self, job: &ImageJob) -> impl std::future::Future<Output = ImageOutcome> + Send;
}

/// The real [`Runner`].
#[derive(Clone, Copy)]
pub struct Hands;

impl Runner for Hands {
    fn available(&self, kind: DriverKind) -> bool {
        driver::find_driver(kind, &driver::search_dirs()).is_some()
    }

    fn blocked(&self, kind: DriverKind) -> Option<String> {
        crate::chat::ready::blocked(kind, agent_name(kind))
    }

    fn image_blocked(&self, seat: &str) -> Option<String> {
        crate::chat::ready::image_blocked(seat)
    }

    fn images_ready(&self) -> bool {
        cfg!(target_os = "macos") && image_script().is_some_and(|s| s.is_file()) && driver::find_binary("node", &driver::search_dirs()).is_some()
    }

    fn image_root(&self) -> Option<PathBuf> {
        crate::pack::machine_dir().ok().map(|d| d.join("bus").join("image"))
    }

    async fn agent(&self, job: &Job) -> Vec<Event> {
        let mut events = Vec::new();
        if let Err(e) = driver::run(job, |ev| events.push(ev)).await {
            events.push(Event::Error { message: e.to_string() });
        }
        events
    }

    async fn image(&self, job: &ImageJob) -> ImageOutcome {
        let dirs = driver::search_dirs();
        let (Some(node), Some(script)) = (driver::find_binary("node", &dirs), image_script()) else {
            return ImageOutcome::failed("pictures are not set up on this computer (node or kun's image script is missing)");
        };
        let mut cmd = crate::quiet::hidden(Command::new(node));
        cmd.arg(&script).args(["--seat", &job.seat]);
        if let Some(r) = &job.ratio {
            cmd.args(["--ratio", r]);
        }
        cmd.arg("--out").arg(&job.out).env("PATH", driver::run_path(&dirs));
        for key in driver::own_session_markers() {
            cmd.env_remove(key);
        }
        if let Some(kun) = script.parent().and_then(Path::parent).and_then(Path::parent) {
            cmd.current_dir(kun);
        }
        let outcome = match run_script(cmd, &job.prompt, IMAGE_LIMIT).await {
            Ok(out) => parse_image_stdout(&out.stdout, out.code),
            Err(e) => ImageOutcome::failed(e),
        };
        crate::chat::ready::note_image(&job.seat, outcome.error.as_deref());
        outcome
    }
}

/// kun's picture script.
fn image_script() -> Option<PathBuf> {
    crate::pack::kun_dir().ok().map(|k| k.join("scripts").join("bus").join("image.mjs"))
}

/// What a finished script left.
#[derive(Debug)]
pub struct ScriptOut {
    pub code: Option<i32>,
    pub stdout: String,
}

/// Kills a process group on drop (a run that was stopped or timed out), unless disarmed. A picture's node
/// starts another node (`media-run`) that dropping the child alone would leave running.
struct GroupKill(Option<u32>);

impl Drop for GroupKill {
    fn drop(&mut self) {
        #[cfg(unix)]
        if let Some(pid) = self.0 {
            let _ = std::process::Command::new("kill").args(["-s", "KILL", "--"]).arg(format!("-{pid}")).stdout(Stdio::null()).stderr(Stdio::null()).status();
        }
        #[cfg(not(unix))]
        let _ = self.0;
    }
}

/// Runs a prepared command with `stdin_text` on its stdin, reading its whole stdout, for at most `limit`.
/// The process (and, on unix, its whole group) is killed when this future is dropped or the time is up.
///
/// # Errors
/// A sentence when it cannot start, fails to run, or runs out of time.
pub async fn run_script(mut cmd: Command, stdin_text: &str, limit: Duration) -> Result<ScriptOut, String> {
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    #[cfg(unix)]
    cmd.process_group(0);
    let mut child = cmd.spawn().map_err(|e| format!("could not start the picture script: {e}"))?;
    let mut group = GroupKill(child.id());
    let stdin = child.stdin.take();
    let bytes = stdin_text.as_bytes().to_vec();
    let write = async move {
        if let Some(mut s) = stdin {
            let _ = s.write_all(&bytes).await;
            let _ = s.shutdown().await;
        }
    };
    let run = async { tokio::join!(write, child.wait_with_output()).1 };
    match tokio::time::timeout(limit, run).await {
        Ok(Ok(out)) => {
            group.0 = None;
            Ok(ScriptOut { code: out.status.code(), stdout: String::from_utf8_lossy(&out.stdout).into_owned() })
        }
        Ok(Err(e)) => Err(format!("the picture script failed: {e}")),
        Err(_) => Err(format!("the picture took longer than {} minutes", limit.as_secs() / 60)),
    }
}

/// The last JSON line of the script's stdout (`{"ok":true,"file":…}` or `{"ok":false,"error":…}`).
#[must_use]
pub fn parse_image_stdout(stdout: &str, code: Option<i32>) -> ImageOutcome {
    let last = stdout.lines().rev().map(str::trim).filter(|l| !l.is_empty()).find_map(|l| serde_json::from_str::<serde_json::Value>(l).ok().filter(|v| v.get("ok").is_some()));
    let Some(v) = last else {
        return ImageOutcome::failed(format!("the picture was not made (the script exited with {})", code.map_or_else(|| "no code".to_owned(), |c| c.to_string())));
    };
    if v["ok"] == true
        && let Some(f) = v["file"].as_str().filter(|f| !f.is_empty())
    {
        return ImageOutcome { file: Some(PathBuf::from(f)), error: None };
    }
    let error = v["error"].as_str().filter(|e| !e.trim().is_empty()).map_or_else(|| "the picture was not made".to_owned(), |e| cap(e.lines().next().unwrap_or(e), 400));
    ImageOutcome::failed(error)
}

fn image_ext(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        _ => None,
    }
}

/// `file` as a picture inside `dir`: it must exist, be a regular image file and canonicalize to a path
/// under `dir` (a link or `..` that leaves it is refused). Returns the canonical path.
#[must_use]
pub fn inside(dir: &Path, file: &Path) -> Option<PathBuf> {
    let root = dir.canonicalize().ok()?;
    let real = file.canonicalize().ok()?;
    (real.starts_with(&root) && real.is_file() && image_ext(&real).is_some()).then_some(real)
}

/// `bus_picture`: the picture at `path` as a `data:` URL, only when it is a png, jpg or webp under `root`
/// and at most 12 MB.
#[must_use]
pub fn picture_data_url(root: &Path, path: &str) -> Option<String> {
    use base64::Engine as _;
    let real = inside(root, Path::new(path))?;
    let meta = std::fs::metadata(&real).ok()?;
    if meta.len() > PICTURE_MAX {
        return None;
    }
    let mime = image_ext(&real)?;
    let bytes = std::fs::read(&real).ok()?;
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

// ----------------------------------------------------------------------------- targets.json

/// The `targets.json` body: the agents installed here with the modes they take, and the picture seats when
/// pictures can be made.
#[must_use]
pub fn targets_json(installed: &[DriverKind], images: &[&str]) -> serde_json::Value {
    let agents: Vec<serde_json::Value> = AGENTS
        .iter()
        .filter(|(k, _)| installed.contains(k))
        .map(|(k, name)| serde_json::json!({ "id": agent_id(*k), "name": name, "modes": if *k == DriverKind::Hermes { vec!["work"] } else { vec!["review", "work"] } }))
        .collect();
    let seats: Vec<serde_json::Value> = images.iter().map(|s| serde_json::json!({ "id": s, "name": if *s == "gemini" { "Gemini" } else { "ChatGPT" } })).collect();
    serde_json::json!({ "agents": agents, "images": seats })
}

/// Writes `targets.json` into the door folder. Blocking (it looks at the disk).
pub fn write_targets<R: Runner>(dir: &Path, runner: &R) {
    // Only agents and picture seats that are here and ready are offered.
    let installed: Vec<DriverKind> = AGENTS.iter().map(|(k, _)| *k).filter(|k| runner.available(*k) && runner.blocked(*k).is_none()).collect();
    let images: Vec<&str> = if runner.images_ready() { IMAGE_SEATS.into_iter().filter(|s| runner.image_blocked(s).is_none()).collect() } else { Vec::new() };
    let body = targets_json(&installed, &images).to_string();
    let _ = crate::web::seats::write_private(&dir.join("targets.json"), body.as_bytes());
}

// ----------------------------------------------------------------------------- replies

/// An agent's events as the reply: its final text (cut to 64 KB), or the failure, with a sign-in or limit
/// message as `login:` / `limit:`.
#[must_use]
pub fn agent_reply(id: &str, kind: DriverKind, events: &[Event]) -> Reply {
    let reply = super::reply_from(id, events);
    if reply.ok {
        let text = cap(reply.text.as_deref().unwrap_or_default(), REPLY_MAX);
        return Reply::answer(id, text);
    }
    let error = reply.error.unwrap_or_default();
    let name = agent_name(kind);
    let mapped = match driver::classify_unavailable(&error) {
        Some(Unavailable::NotSignedIn | Unavailable::NoSubscription) => format!("login: {name} needs a sign-in"),
        Some(Unavailable::Restricted) => format!("login: {name} needs its account verified: open it once in a terminal"),
        Some(Unavailable::UsageLimit { resets_at }) => format!("limit: {name} reached its usage limit{}", resets_at.map(|r| format!(" (resets {r})")).unwrap_or_default()),
        // Antigravity's account check, and an agent that stopped without a word (Hermes signed out prints only to stderr).
        None if error.contains("Verify your account") => format!("login: {name} needs its account verified: open it once in a terminal"),
        None if error.starts_with("the seat ") => format!("{name} stopped without an answer: open it once in a terminal (it may need a sign-in)"),
        None => cap(&error, 2000),
    };
    Reply::failure(id, mapped)
}

impl Bus {
    fn result(rec: &RunRecord, kind: BusKind, from: &str, title: &str, reply: &Reply) -> BusResult {
        let ok = reply.ok;
        BusResult {
            job_id: rec.root_job.clone(),
            kind,
            from: from.to_owned(),
            title: title.to_owned(),
            text: if ok { reply.text.clone().unwrap_or_default() } else { reply.error.clone().unwrap_or_default() },
            files: reply.files.clone().unwrap_or_default(),
            ok,
            private: rec.private,
        }
    }

    /// Answers one claimed bus request and frees its work file. Every decision comes from the registry.
    pub async fn serve_bus<R: Runner>(&self, dir: &Path, runner: &R, req: BusRequest) {
        let reply = self.handle(runner, &req).await;
        if let Err(e) = write_out(dir, &reply) {
            tracing::warn!("door: could not write the answer for {}: {e}", req.id);
        }
        finish(dir, &req.id);
    }

    async fn handle<R: Runner>(&self, runner: &R, req: &BusRequest) -> Reply {
        let id = req.id.as_str();
        let known = req.from.as_deref().and_then(|t| self.lookup(t));
        if let Err(why) = judge(known.as_ref().map(|(r, _)| r), &req.target, req.mode) {
            return self.failed(known.as_ref().map(|(r, _)| r), req, why);
        }
        let Some((rec, mut gone)) = known else { return Reply::failure(id, refused("no run behind this request")) };
        let (rec, gone) = (&rec, &mut gone);
        match &req.target {
            Target::Seat => Reply::failure(id, "a seat request has no target"),
            Target::Chat => {
                let title = if req.title.is_empty() { agent_name(rec.driver).to_owned() } else { req.title.clone() };
                let reply = Reply::answer(id, "posted".to_owned());
                let posted = BusResult { job_id: rec.root_job.clone(), kind: BusKind::Post, from: agent_id(rec.driver).to_owned(), title, text: req.prompt.clone(), files: Vec::new(), ok: true, private: rec.private };
                if self.emit(posted) { reply } else { Reply::failure(id, "the chat is not open") }
            }
            Target::Agent(kind) => self.agent_call(runner, req, rec, gone, *kind).await,
            Target::Image(seat) => self.image_call(runner, req, rec, gone, seat).await,
        }
    }

    /// A refused or busy request is a failed one: the chat hears of it when the caller is known.
    fn failed(&self, rec: Option<&RunRecord>, req: &BusRequest, why: String) -> Reply {
        let reply = Reply::failure(&req.id, why);
        if let Some(rec) = rec {
            match &req.target {
                Target::Agent(k) => {
                    self.emit(Self::result(rec, BusKind::Answer, agent_id(*k), agent_name(*k), &reply));
                }
                Target::Image(s) => {
                    self.emit(Self::result(rec, BusKind::Image, s, s, &reply));
                }
                Target::Chat | Target::Seat => {}
            }
        }
        reply
    }

    async fn agent_call<R: Runner>(&self, runner: &R, req: &BusRequest, rec: &RunRecord, gone: &mut watch::Receiver<()>, kind: DriverKind) -> Reply {
        if !runner.available(kind) {
            return self.failed(Some(rec), req, format!("{} is not installed on this computer", agent_name(kind)));
        }
        // An agent that is signed out or at its limit is refused without starting it.
        if let Some(why) = runner.blocked(kind) {
            return self.failed(Some(rec), req, why);
        }
        let permit = match self.take(Slot::Agent) {
            Ok(p) => p,
            Err(why) => return self.failed(Some(rec), req, why),
        };
        let permission = if req.mode == Mode::Review { PermissionMode::ReadOnly } else { PermissionMode::Auto };
        let child = RunRecord { job_id: format!("bus-{}", req.id), root_job: rec.root_job.clone(), private: rec.private, mode: permission, driver: kind, route: rec.route, locked: rec.locked, cwd: rec.cwd.clone(), settings: rec.settings.clone(), depth: rec.depth + 1 };
        let Some(guard) = self.register(child) else {
            return self.failed(Some(rec), req, "could not make a token for the run".to_owned());
        };
        let job = Job {
            job_id: format!("bus-{}", req.id),
            driver: kind,
            prompt: req.prompt.clone(),
            cwd: rec.cwd.clone(),
            session: None,
            timeout_secs: Some(AGENT_SECS),
            // The workspace's deny rules hold for a called Claude as for the chat's own, whichever agent called it.
            extra_args: match (&rec.settings, kind) {
                (Some(file), DriverKind::Claude) => vec!["--settings".to_owned(), file.clone()],
                _ => Vec::new(),
            },
            env: vec![(BUS_ENV.to_owned(), guard.token().to_owned())],
            permission_mode: permission,
            seat: None,
        };
        let events = tokio::select! {
            events = runner.agent(&job) => Some(events),
            () = ended(gone) => None,
        };
        drop(guard);
        drop(permit);
        let Some(events) = events else {
            return Reply::failure(&req.id, "interrupted");
        };
        let reply = agent_reply(&req.id, kind, &events);
        self.emit(Self::result(rec, BusKind::Answer, agent_id(kind), agent_name(kind), &reply));
        reply
    }

    async fn image_call<R: Runner>(&self, runner: &R, req: &BusRequest, rec: &RunRecord, gone: &mut watch::Receiver<()>, seat: &str) -> Reply {
        if let Some(why) = runner.image_blocked(seat) {
            return self.failed(Some(rec), req, why);
        }
        let permit = match self.picture_slot(runner) {
            Ok(p) => p,
            Err(why) => return self.failed(Some(rec), req, why),
        };
        let Some(root) = runner.image_root() else {
            return self.failed(Some(rec), req, "pictures have no folder on this computer".to_owned());
        };
        let job = ImageJob { seat: seat.to_owned(), ratio: req.ratio.clone(), prompt: req.prompt.clone(), out: root.join(&req.id) };
        let outcome = tokio::select! {
            o = make_picture(runner, &job) => Some(o),
            () = ended(gone) => None,
        };
        drop(permit);
        let Some(outcome) = outcome else {
            return Reply::failure(&req.id, "interrupted");
        };
        let reply = match outcome {
            Ok(file) => {
                let mut r = Reply::answer(&req.id, "1 picture".to_owned());
                r.files = Some(vec![file.display().to_string()]);
                r
            }
            Err(e) => Reply::failure(&req.id, e),
        };
        self.emit(Self::result(rec, BusKind::Image, seat, seat, &reply));
        reply
    }

    fn picture_slot<R: Runner>(&self, runner: &R) -> Result<Permit, String> {
        if !runner.images_ready() {
            return Err("pictures are not available on this computer".to_owned());
        }
        self.take(Slot::Image)
    }

    // ------------------------------------------------------------------------- seats

    /// The rules for a web seat request: a request without `from` is the old one and stands; one with `from`
    /// must name a known, non-private run.
    ///
    /// # Errors
    /// A `refused:` sentence.
    pub fn check_seat(&self, from: Option<&str>) -> Result<(), String> {
        let Some(from) = from.filter(|f| !f.is_empty()) else {
            return Ok(());
        };
        judge(self.lookup(from).as_ref().map(|(r, _)| r), &Target::Seat, Mode::Review)
    }

    // ------------------------------------------------------------------------- the person's own picture

    /// `bus_image`: one picture for the person, one at a time. No `bus://result`.
    pub async fn person_image<R: Runner>(&self, runner: &R, job_id: &str, prompt: &str, seat: Option<&str>, ratio: Option<&str>) -> BusImage {
        let seat_id = seat.filter(|s| !s.is_empty()).unwrap_or(IMAGE_SEATS[0]).to_owned();
        let fail = |e: String| BusImage { ok: false, file: None, seat: seat_id.clone(), error: Some(e) };
        if !IMAGE_SEATS.contains(&seat_id.as_str()) {
            return fail(format!("unknown picture seat `{}`", seat_id.chars().take(24).collect::<String>()));
        }
        if let Some(r) = ratio.filter(|r| !r.is_empty())
            && !RATIOS.contains(&r)
        {
            return fail("unknown ratio".to_owned());
        }
        if prompt.trim().is_empty() || prompt.len() > crate::web::MAX_PROMPT_BYTES {
            return fail("the prompt is empty or too large".to_owned());
        }
        if job_id.is_empty() || job_id.len() > 64 || !job_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
            return fail("job id is invalid".to_owned());
        }
        let permit = match self.picture_slot(runner) {
            Ok(p) => p,
            Err(why) => return fail(why),
        };
        let Some(root) = runner.image_root() else {
            return fail("pictures have no folder on this computer".to_owned());
        };
        let (tx, mut rx) = oneshot::channel();
        {
            let mut pictures = locked(&self.0.pictures);
            if pictures.contains_key(job_id) {
                return fail("that picture is already being made".to_owned());
            }
            pictures.insert(job_id.to_owned(), tx);
        }
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
        let job = ImageJob { seat: seat_id.clone(), ratio: ratio.filter(|r| !r.is_empty()).map(str::to_owned), prompt: prompt.to_owned(), out: root.join(format!("{job_id}-{stamp}")) };
        let outcome = tokio::select! {
            o = make_picture(runner, &job) => Some(o),
            _ = &mut rx => None,
        };
        locked(&self.0.pictures).remove(job_id);
        drop(permit);
        match outcome {
            None => fail("stopped".to_owned()),
            Some(Err(e)) => fail(e),
            Some(Ok(file)) => BusImage { ok: true, file: Some(file.display().to_string()), seat: seat_id, error: None },
        }
    }

    /// `bus_stop`: cancels the person's picture. True when it was being made.
    #[must_use]
    pub fn stop_picture(&self, job_id: &str) -> bool {
        locked(&self.0.pictures).remove(job_id).is_some_and(|tx| tx.send(()).is_ok())
    }
}

/// Resolves when the run that asked has ended.
async fn ended(gone: &mut watch::Receiver<()>) {
    while gone.changed().await.is_ok() {}
}

/// Makes the picture and checks the file: it must be an image that canonicalizes to inside the job's folder.
async fn make_picture<R: Runner>(runner: &R, job: &ImageJob) -> Result<PathBuf, String> {
    let _ = std::fs::create_dir_all(&job.out);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;
        let _ = std::fs::set_permissions(&job.out, std::fs::Permissions::from_mode(0o700));
    }
    let out = runner.image(job).await;
    if let Some(e) = out.error {
        return Err(e);
    }
    let file = out.file.ok_or_else(|| "the picture was not made".to_owned())?;
    inside(&job.out, &file).ok_or_else(|| "the picture is not inside its folder, so it is not used".to_owned())
}

#[cfg(test)]
#[path = "bus_test.rs"]
mod tests;
