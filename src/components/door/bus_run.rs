use std::path::Path;

use tokio::sync::{oneshot, watch};

use super::{
    bus_hands::Runner,
    bus_parse::{agent_id, agent_name, cap},
    bus_picture::{ImageJob, make_picture},
    bus_registry::{Bus, Permit, Slot, locked},
    bus_rules::{RunRecord, judge, refused},
    bus_types::{BusImage, BusKind, BusRequest, BusResult, Mode, Target},
    config::{AGENT_SECS, BUS_ENV, HUB_SEAT, IMAGE_SEATS, RATIOS, REPLY_MAX},
    files::{finish, write_out},
    types::Reply,
};
use crate::driver::{self, DriverKind, Event, Job, PermissionMode, Unavailable};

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

    pub(super) async fn handle<R: Runner>(&self, runner: &R, req: &BusRequest) -> Reply {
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
            // Another agent may be asked from private work (the data policy): it never gets the keys.
            prompt: if kind == DriverKind::Claude { req.prompt.clone() } else { crate::gate::redact::redact(&req.prompt).0 },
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
            thread: None,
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
        let seat_id = match seat.filter(|s| !s.is_empty()) {
            Some(named) => named.to_owned(),
            None => first_seat(runner).await.to_owned(),
        };
        let fail = |e: String| BusImage { ok: false, file: None, seat: seat_id.clone(), error: Some(e) };
        let paid = seat_id == HUB_SEAT;
        if !paid && !IMAGE_SEATS.contains(&seat_id.as_str()) {
            return fail(format!("unknown picture seat `{}`", seat_id.chars().take(24).collect::<String>()));
        }
        if let Some(r) = ratio.filter(|r| !r.is_empty())
            && !RATIOS.contains(&r)
        {
            return fail("unknown ratio".to_owned());
        }
        if prompt.trim().is_empty() || prompt.len() > crate::brainstorm::MAX_PROMPT_BYTES {
            return fail("the prompt is empty or too large".to_owned());
        }
        if job_id.is_empty() || job_id.len() > 64 || !job_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
            return fail("job id is invalid".to_owned());
        }
        if paid && !runner.hub_ready().await {
            return fail("sign in to Kun in Settings to make pictures with OpenRouter".to_owned());
        }
        let slot = if paid { self.take(Slot::Image) } else { self.picture_slot(runner) };
        let permit = match slot {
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

/// The seat for a picture that names none: the first web seat that can draw here, else the paid one when this
/// computer is signed in to kun.
async fn first_seat<R: Runner>(runner: &R) -> &'static str {
    if runner.images_ready()
        && let Some(seat) = IMAGE_SEATS.into_iter().find(|s| runner.image_blocked(s).is_none())
    {
        return seat;
    }
    if runner.hub_ready().await { HUB_SEAT } else { IMAGE_SEATS[0] }
}

/// Resolves when the run that asked has ended.
async fn ended(gone: &mut watch::Receiver<()>) {
    while gone.changed().await.is_ok() {}
}
