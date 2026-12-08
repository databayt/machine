//! door — a spool folder other programs on this computer drop a question into; Machine asks a web seat and
//! writes the answer back. No socket, no new port: files and renames only.
//!
//! ```text
//! ~/.kun/machine/door/            (KUN_DOOR_DIR overrides)
//!   alive            {"pid", "at"}  rewritten every 10 s while the app runs
//!   in/<uuid>.json   {id, seat, prompt, created_at}   a client writes <uuid>.tmp, then renames
//!   work/<uuid>.json                                   Machine claims by renaming here
//!   out/<uuid>.json  {id, ok, text?, error?}           written as .tmp, then renamed
//! ```
//!
//! A request runs through `web::run_seat`, so the seat's guardrails (one ask at a time, the 45 s gap, the
//! timeouts, `login:` / `limit:` messages) are the web feature's and are not repeated. Requests of one seat
//! run one after another, oldest first; different seats run side by side. At start, a `work/` file older
//! than five minutes was cut off by a quit: it gets an `interrupted` answer. Files are owner-only on unix.
//!
//! Command: `door_status`. The plugin starts the door once, at app setup.

use std::{
    collections::HashSet,
    ffi::OsString,
    path::{Path, PathBuf},
    sync::{
        LazyLock, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, SystemTime},
};

use serde::{Deserialize, Serialize};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use ts_rs::TS;

use crate::driver::Event;

#[path = "bus.rs"]
pub mod bus;

/// The bus version `alive` announces.
pub const BUS_VERSION: u8 = 1;

/// How often the folder is looked at.
const POLL_EVERY: Duration = Duration::from_secs(1);
/// How often `alive` is rewritten.
const BEAT_EVERY: Duration = Duration::from_secs(10);
/// A `work/` file older than this at start-up was cut off.
pub const STALE_AFTER: Duration = Duration::from_mins(5);
/// The longest a request file may be (the prompt limit plus the envelope).
const MAX_REQUEST_BYTES: u64 = crate::web::MAX_PROMPT_BYTES as u64 + 4 * 1024;

// ----------------------------------------------------------------------------- types

/// A request a client left in `in/`.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Request {
    pub id: String,
    pub seat: String,
    pub prompt: String,
    #[serde(default)]
    pub created_at: Option<String>,
    /// The bus token of the run that asks (`KUN_BUS_RUN`). Absent: the old request, which stands.
    #[serde(default)]
    pub from: Option<String>,
}

/// What Machine leaves in `out/`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Reply {
    pub id: String,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    /// Absolute paths of what a picture request made.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub files: Option<Vec<String>>,
}

impl Reply {
    fn answer(id: &str, text: String) -> Self {
        Self { id: id.to_owned(), ok: true, text: Some(text), error: None, files: None }
    }

    fn failure(id: &str, error: impl Into<String>) -> Self {
        Self { id: id.to_owned(), ok: false, text: None, error: Some(error.into()), files: None }
    }
}

/// `door_status` — whether the door is open and how many requests wait.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "door/types.ts")]
pub struct DoorStatus {
    pub open: bool,
    pub dir: String,
    /// Requests in `in/`.
    pub waiting: u32,
    /// Requests being asked right now.
    pub working: u32,
}

#[derive(Serialize, Deserialize)]
struct Alive {
    pid: u32,
    at: u64,
    /// The bus version this app speaks (0 or absent: none).
    #[serde(default)]
    bus: u8,
}

// ----------------------------------------------------------------------------- pure

/// The spool folder: `KUN_DOOR_DIR` when set and not empty, else `<machine dir>/door`.
#[must_use]
pub fn resolve_dir(env: Option<OsString>, machine: &Path) -> PathBuf {
    match env {
        Some(v) if !v.is_empty() => PathBuf::from(v),
        _ => machine.join("door"),
    }
}

fn door_dir() -> Option<PathBuf> {
    let machine = crate::pack::machine_dir().ok()?;
    Some(resolve_dir(std::env::var_os("KUN_DOOR_DIR"), &machine))
}

/// A request id is the file's name: a short word of letters, digits and dashes (a uuid), nothing a path could use.
#[must_use]
pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && !id.starts_with('-') && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// The `alive` file's text for this process at `at_ms` (epoch milliseconds).
#[must_use]
pub fn alive_text(pid: u32, at_ms: u64) -> String {
    serde_json::to_string(&Alive { pid, at: at_ms, bus: BUS_VERSION }).unwrap_or_default()
}

/// Reads a request: its file name gives the id, the body must agree with it, the seat must be one kun
/// lists with an adapter (`seats`), and the prompt must be there and not too large.
///
/// # Errors
/// The reason, as the client reads it in `error`.
pub fn parse_request(file_stem: &str, text: &str, seats: &[String]) -> Result<Request, String> {
    if !valid_id(file_stem) {
        return Err("bad request id".to_owned());
    }
    let req: Request = serde_json::from_str(text).map_err(|e| format!("unreadable request: {e}"))?;
    if req.id != file_stem {
        return Err("the request id does not match its file name".to_owned());
    }
    if !crate::web::valid_seat_id(&req.seat) || !seats.contains(&req.seat) {
        return Err(format!("unknown seat `{}`", req.seat.chars().take(32).collect::<String>()));
    }
    if req.prompt.trim().is_empty() {
        return Err("the prompt is empty".to_owned());
    }
    if req.prompt.len() > crate::web::MAX_PROMPT_BYTES {
        return Err(format!("the prompt is larger than {} bytes", crate::web::MAX_PROMPT_BYTES));
    }
    Ok(req)
}

/// The id a request file is named for: `<id>.json`; a temporary (`.tmp`) or any other file is not a request.
#[must_use]
pub fn request_stem(file_name: &str) -> Option<&str> {
    file_name.strip_suffix(".json").filter(|s| valid_id(s))
}

/// What a run's events came to: the final answer, or why there was none. The last `Done` result wins, else
/// the last text; an `Error` event (its `login:` / `limit:` prefix kept) fails the request.
#[must_use]
pub fn reply_from(id: &str, events: &[Event]) -> Reply {
    let mut text: Option<String> = None;
    for e in events {
        match e {
            Event::Error { message } => return Reply::failure(id, message.clone()),
            Event::Text { text: t } => text = Some(t.clone()),
            Event::Done { ok, result, .. } => {
                if let Some(r) = result {
                    text = Some(r.clone());
                }
                if !ok {
                    return Reply::failure(id, text.unwrap_or_else(|| "the seat did not finish".to_owned()));
                }
            }
            _ => {}
        }
    }
    text.filter(|t| !t.trim().is_empty()).map_or_else(|| Reply::failure(id, "the seat gave no answer"), |t| Reply::answer(id, t))
}

/// The `work/` files whose age at `now` is over `max`, and so were cut off by a quit.
#[must_use]
pub fn stale_work(files: &[(String, SystemTime)], now: SystemTime, max: Duration) -> Vec<String> {
    files
        .iter()
        .filter(|(_, modified)| now.duration_since(*modified).is_ok_and(|age| age > max))
        .map(|(name, _)| name.clone())
        .collect()
}

// ----------------------------------------------------------------------------- files

fn sub(dir: &Path, name: &str) -> PathBuf {
    dir.join(name)
}

/// Makes `in/`, `work/` and `out/`, owner-only on unix.
///
/// # Errors
/// When a folder cannot be made.
pub fn ensure_dirs(dir: &Path) -> std::io::Result<()> {
    for name in ["in", "work", "out"] {
        let path = sub(dir, name);
        std::fs::create_dir_all(&path)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt as _;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700))?;
        }
    }
    Ok(())
}

/// Claims `in/<stem>.json` by renaming it into `work/`. `Ok(false)` when it is already gone (another reader won).
///
/// # Errors
/// An I/O error other than the file being gone.
pub fn claim(dir: &Path, stem: &str) -> std::io::Result<bool> {
    match std::fs::rename(sub(dir, "in").join(format!("{stem}.json")), sub(dir, "work").join(format!("{stem}.json"))) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e),
    }
}

/// Writes `out/<id>.json` through a temporary file and a rename.
///
/// # Errors
/// When the file cannot be written.
pub fn write_out(dir: &Path, reply: &Reply) -> std::io::Result<()> {
    let text = serde_json::to_string(reply).map_err(std::io::Error::other)?;
    crate::web::seats::write_private(&sub(dir, "out").join(format!("{}.json", reply.id)), text.as_bytes())
}

/// Removes the claimed file once its answer is out.
fn finish(dir: &Path, stem: &str) {
    let _ = std::fs::remove_file(sub(dir, "work").join(format!("{stem}.json")));
}

/// The `.json` files of `<dir>/<name>` with their modification times, oldest first.
fn listing(dir: &Path, name: &str) -> Vec<(String, SystemTime)> {
    let mut rows: Vec<(String, SystemTime)> = std::fs::read_dir(sub(dir, name))
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter_map(|e| {
            let file = e.file_name().to_string_lossy().into_owned();
            let stem = request_stem(&file)?.to_owned();
            let modified = e.metadata().ok()?.modified().ok()?;
            Some((stem, modified))
        })
        .collect();
    rows.sort_by(|a, b| a.1.cmp(&b.1).then_with(|| a.0.cmp(&b.0)));
    rows
}

/// Start-up cleanup: every `work/` file older than [`STALE_AFTER`] gets an `interrupted` answer and goes.
#[must_use]
pub fn clean_stale(dir: &Path, now: SystemTime) -> usize {
    let files = listing(dir, "work");
    let stale = stale_work(&files, now, STALE_AFTER);
    for stem in &stale {
        let _ = write_out(dir, &Reply::failure(stem, "interrupted"));
        finish(dir, stem);
    }
    stale.len()
}

fn read_request(dir: &Path, stem: &str, seats: &[String]) -> Result<Request, String> {
    let path = sub(dir, "work").join(format!("{stem}.json"));
    let meta = std::fs::metadata(&path).map_err(|e| format!("unreadable request: {e}"))?;
    if meta.len() > MAX_REQUEST_BYTES {
        return Err("the request is too large".to_owned());
    }
    let text = std::fs::read_to_string(&path).map_err(|e| format!("unreadable request: {e}"))?;
    parse_request(stem, &text, seats)
}

fn write_alive(dir: &Path, now_ms: u64) {
    let _ = crate::web::seats::write_private(&sub(dir, "alive"), alive_text(std::process::id(), now_ms).as_bytes());
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

// ----------------------------------------------------------------------------- the loop

/// Seats with a request being asked: one request per seat at a time.
static RUNNING: LazyLock<Mutex<HashSet<String>>> = LazyLock::new(Mutex::default);
static STARTED: AtomicBool = AtomicBool::new(false);

fn running() -> std::sync::MutexGuard<'static, HashSet<String>> {
    RUNNING.lock().unwrap_or_else(PoisonError::into_inner)
}

/// What asks a seat: the web feature's door in the app, a stand-in in tests.
trait Asker: Send + Sync + 'static {
    fn ask(&self, seat: &str, prompt: &str) -> impl std::future::Future<Output = Vec<Event>> + Send;
}

#[derive(Clone, Copy)]
struct WebAsker;

impl bus::Runner for WebAsker {
    fn available(&self, kind: crate::driver::DriverKind) -> bool {
        bus::Hands.available(kind)
    }

    fn blocked(&self, kind: crate::driver::DriverKind) -> Option<String> {
        bus::Hands.blocked(kind)
    }

    fn image_blocked(&self, seat: &str) -> Option<String> {
        bus::Hands.image_blocked(seat)
    }

    fn images_ready(&self) -> bool {
        bus::Hands.images_ready()
    }

    fn image_root(&self) -> Option<PathBuf> {
        bus::Hands.image_root()
    }

    fn agent(&self, job: &crate::driver::Job) -> impl std::future::Future<Output = Vec<Event>> + Send {
        bus::Hands.agent(job)
    }

    fn image(&self, job: &bus::ImageJob) -> impl std::future::Future<Output = bus::ImageOutcome> + Send {
        bus::Hands.image(job)
    }
}

impl Asker for WebAsker {
    async fn ask(&self, seat: &str, prompt: &str) -> Vec<Event> {
        let mut events = Vec::new();
        crate::web::run_seat(seat, prompt, |e| events.push(e)).await;
        events
    }
}

/// A claimed request: a web seat's, or the bus's.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Work {
    Seat(Request),
    Bus(bus::BusRequest),
}

/// One pass over `in/`: claims what can run (oldest first, one per seat), answers what is invalid, and
/// returns the claimed seat requests. A request for a seat that is already being asked stays in `in/`.
/// Bus requests (they name a `target`) are not touched: see [`take_work`].
#[must_use]
pub fn take_requests(dir: &Path, seats: &[String]) -> Vec<Request> {
    scan(dir, seats, false)
        .into_iter()
        .filter_map(|w| match w {
            Work::Seat(r) => Some(r),
            Work::Bus(_) => None,
        })
        .collect()
}

/// [`take_requests`] and the bus requests too. A bus request is never held back by a busy seat, and a seat
/// request never by the bus: the bus's limits are checked when it is served.
#[must_use]
pub fn take_work(dir: &Path, seats: &[String]) -> Vec<Work> {
    scan(dir, seats, true)
}

fn scan(dir: &Path, seats: &[String], with_bus: bool) -> Vec<Work> {
    let mut taken = Vec::new();
    for (stem, _) in listing(dir, "in") {
        let text = std::fs::read_to_string(sub(dir, "in").join(format!("{stem}.json"))).ok();
        if text.as_deref().is_some_and(bus::is_bus_text) {
            if !with_bus || !matches!(claim(dir, &stem), Ok(true)) {
                continue;
            }
            match read_bus(dir, &stem) {
                Ok(req) => taken.push(Work::Bus(req)),
                Err(why) => {
                    let _ = write_out(dir, &Reply::failure(&stem, why));
                    finish(dir, &stem);
                }
            }
            continue;
        }
        // Peek first so a request for a busy seat is left alone, then claim and judge the claimed copy.
        let peek = text.and_then(|t| serde_json::from_str::<Request>(&t).ok());
        if let Some(p) = &peek
            && running().contains(&p.seat)
        {
            continue;
        }
        if !matches!(claim(dir, &stem), Ok(true)) {
            continue;
        }
        match read_request(dir, &stem, seats) {
            Ok(req) => {
                if running().insert(req.seat.clone()) {
                    taken.push(Work::Seat(req));
                } else {
                    // Another request took the seat during this pass: put it back for the next one.
                    let _ = std::fs::rename(sub(dir, "work").join(format!("{stem}.json")), sub(dir, "in").join(format!("{stem}.json")));
                }
            }
            Err(why) => {
                let _ = write_out(dir, &Reply::failure(&stem, why));
                finish(dir, &stem);
            }
        }
    }
    taken
}

fn read_bus(dir: &Path, stem: &str) -> Result<bus::BusRequest, String> {
    let path = sub(dir, "work").join(format!("{stem}.json"));
    let meta = std::fs::metadata(&path).map_err(|e| format!("unreadable request: {e}"))?;
    if meta.len() > MAX_REQUEST_BYTES {
        return Err("the request is too large".to_owned());
    }
    bus::parse_bus(stem, &std::fs::read_to_string(&path).map_err(|e| format!("unreadable request: {e}"))?)
}

/// Asks one claimed request, writes its answer and frees its seat.
async fn serve<A: Asker>(dir: &Path, asker: &A, req: Request) {
    let events = asker.ask(&req.seat, &req.prompt).await;
    let reply = reply_from(&req.id, &events);
    if let Err(e) = write_out(dir, &reply) {
        tracing::warn!("door: could not write the answer for {}: {e}", req.id);
    }
    finish(dir, &req.id);
    running().remove(&req.seat);
}

/// Asks one claimed seat request after the bus's rule for a `from`: a request with none is the old one and
/// runs as ever; one naming an unknown or private run is refused, and its seat is freed.
async fn serve_seat<A: Asker>(dir: &Path, bus: &bus::Bus, asker: &A, req: Request) {
    match bus.check_seat(req.from.as_deref()) {
        Ok(()) => serve(dir, asker, req).await,
        Err(why) => {
            let _ = write_out(dir, &Reply::failure(&req.id, why));
            finish(dir, &req.id);
            running().remove(&req.seat);
        }
    }
}

/// How often `targets.json` is refreshed.
const TARGETS_EVERY: Duration = Duration::from_mins(1);

/// Opens the door: cleans up, then looks at `in/` every second and keeps `alive` fresh.
async fn run<A: Asker + bus::Runner + Clone>(dir: PathBuf, asker: A) {
    if let Err(e) = ensure_dirs(&dir) {
        tracing::warn!("door: {} is not usable: {e}", dir.display());
        return;
    }
    let cleaned = clean_stale(&dir, SystemTime::now());
    if cleaned > 0 {
        tracing::info!("door: {cleaned} interrupted request(s) answered");
    }
    // The targets first: a client that sees `alive` with `bus` finds them.
    {
        let (dir, asker) = (dir.clone(), asker.clone());
        let _ = tokio::task::spawn_blocking(move || bus::write_targets(&dir, &asker)).await;
    }
    write_alive(&dir, now_ms());
    let mut last_beat = tokio::time::Instant::now();
    let mut last_targets = tokio::time::Instant::now();
    let bus = bus::global().clone();
    loop {
        tokio::time::sleep(POLL_EVERY).await;
        if last_targets.elapsed() >= TARGETS_EVERY {
            let (dir, asker) = (dir.clone(), asker.clone());
            tokio::task::spawn_blocking(move || bus::write_targets(&dir, &asker));
            last_targets = tokio::time::Instant::now();
        }
        if last_beat.elapsed() >= BEAT_EVERY {
            write_alive(&dir, now_ms());
            last_beat = tokio::time::Instant::now();
        }
        let scan = {
            let dir = dir.clone();
            tokio::task::spawn_blocking(move || {
                if listing(&dir, "in").is_empty() {
                    return Vec::new();
                }
                let seats: Vec<String> = crate::web::seat_infos().into_iter().filter(|s| s.adapter).map(|s| s.id).collect();
                take_work(&dir, &seats)
            })
            .await
        };
        for work in scan.unwrap_or_default() {
            let (dir, asker, bus) = (dir.clone(), asker.clone(), bus.clone());
            tauri::async_runtime::spawn(async move {
                match work {
                    Work::Seat(req) => serve_seat(&dir, &bus, &asker, req).await,
                    Work::Bus(req) => bus.serve_bus(&dir, &asker, req).await,
                }
            });
        }
    }
}

/// Starts the door once for the whole app, however many windows there are.
fn start() {
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    let Some(dir) = door_dir() else {
        tracing::warn!("door: there is no home folder, so the door stays shut");
        return;
    };
    tauri::async_runtime::spawn(run(dir, WebAsker));
}

/// `door_status` — whether the door is open (its heartbeat is fresh) and what is waiting.
#[tauri::command]
async fn door_status() -> DoorStatus {
    tokio::task::spawn_blocking(|| {
        let Some(dir) = door_dir() else {
            return DoorStatus { open: false, dir: String::new(), waiting: 0, working: 0 };
        };
        let at = std::fs::read_to_string(sub(&dir, "alive")).ok().and_then(|t| serde_json::from_str::<Alive>(&t).ok()).map_or(0, |a| a.at);
        let fresh = now_ms().saturating_sub(at) < 3 * u64::try_from(BEAT_EVERY.as_millis()).unwrap_or(10_000);
        DoorStatus {
            open: fresh,
            dir: dir.display().to_string(),
            waiting: u32::try_from(listing(&dir, "in").len()).unwrap_or(u32::MAX),
            working: u32::try_from(listing(&dir, "work").len()).unwrap_or(u32::MAX),
        }
    })
    .await
    .unwrap_or(DoorStatus { open: false, dir: String::new(), waiting: 0, working: 0 })
}

/// Why a message that cites private data gets no picture.
const PRIVATE_IMAGE: &str = "refused: this message cites private data (a CRM record), so it never goes to a picture seat";

/// `bus_image` — a picture for the person's own /image: `seat` (default gemini) and `ratio` are checked
/// against kun's lists; refused when the department's data class is private or `private` is true (the message cites a CRM record). One picture at a time; no
/// `bus://result`. `repo` is accepted for the chat's sake and not used.
#[tauri::command]
#[allow(clippy::too_many_arguments, unused_variables)]
async fn bus_image(job_id: String, prompt: String, seat: Option<String>, ratio: Option<String>, department: Option<String>, repo: Option<String>, private: Option<bool>) -> bus::BusImage {
    let seat_name = seat.clone().filter(|s| !s.is_empty()).unwrap_or_else(|| bus::IMAGE_SEATS[0].to_owned());
    let no = |why: String| bus::BusImage { ok: false, file: None, seat: seat_name.clone(), error: Some(why) };
    // A message that cites a CRM record (client data) never goes to a picture seat, whatever the department.
    if private == Some(true) {
        return no(PRIVATE_IMAGE.to_owned());
    }
    // The same class function `ask` uses: a private department's words stay out of a picture seat.
    let dept = tokio::task::spawn_blocking(move || {
        let settings = crate::settings::load().map_err(|e| e.to_string())?;
        let resolved = crate::profile::current().map_err(|e| e.to_string())?;
        Ok::<_, String>(crate::chat::department_for(&resolved.profile, &settings.department, department.as_deref()))
    })
    .await;
    let dept = match dept {
        Ok(Ok(d)) => d,
        Ok(Err(e)) => return no(e),
        Err(e) => return no(e.to_string()),
    };
    match crate::chat::run_class_in(&dept, None, false).await {
        Ok(crate::pack::DataClass::Private) => return no("refused: this department works on private data, so it never goes to a picture seat".to_owned()),
        Ok(_) => {}
        Err(e) => return no(e.to_string()),
    }
    bus::global().person_image(&WebAsker, &job_id, &prompt, seat.as_deref(), ratio.as_deref()).await
}

/// `bus_stop` — cancels the person's picture. True when it was being made.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn bus_stop(job_id: String) -> bool {
    bus::global().stop_picture(&job_id)
}

/// `bus_picture` — a picture the bus made, as a `data:` URL. Only a png, jpg or webp inside
/// `<machine dir>/bus/image`, at most 12 MB; anything else is `None`.
#[tauri::command]
async fn bus_picture(path: String) -> Option<String> {
    tokio::task::spawn_blocking(move || {
        let root = bus::Runner::image_root(&WebAsker)?;
        bus::picture_data_url(&root, &path)
    })
    .await
    .ok()
    .flatten()
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("door")
        .invoke_handler(tauri::generate_handler![door_status, bus_image, bus_stop, bus_picture])
        .setup(|app, _api| {
            bus::global().set_app(app);
            start();
            Ok(())
        })
        .on_event(|_app, event| {
            // A quit takes the heartbeat with it, so a client sees a closed door at once.
            if matches!(event, tauri::RunEvent::Exit)
                && let Some(dir) = door_dir()
            {
                let _ = std::fs::remove_file(sub(&dir, "alive"));
            }
        })
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
