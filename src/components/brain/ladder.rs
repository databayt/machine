//! `brain::ladder` — the one ladder of brains that chat, heal and install climb.
//!
//! A rung is one way to get a model's answer: an installed code agent (the person's own sign-in), opencode on
//! a free model, a free route (Claude Code's CLI on a proxy), or a signed-in chat site (chat only). The pure
//! half decides the order from facts (what is installed, what is signed in); the other half reads those facts
//! from this computer, each probe behind one timeout and never through a shell.
//!
//! [`pick_brain`] is the order heal and install use: the person's own pick when it is installed and signed
//! in, then the other signed-in drivers, then opencode on its free model, then the free routes, then nothing
//! (the scripts alone). Private work never leaves Claude, so its ladder is empty. Chat adds its own seats and
//! keeps its route-first order on top of [`agent_rungs`] and [`RungGate`].

use std::time::Duration;

use serde::Serialize;
use tokio::process::Command;
use ts_rs::TS;

use super::Brain;
use crate::{
    driver::{self, DriverKind, Event},
    profile::OsStore,
};

/// Opencode's free model when `opencode models` cannot say (or lists none): the id the `OpenCode` Zen free tier
/// serves. A free model needs no sign-in.
pub const OPENCODE_FREE_MODEL: &str = "opencode/deepseek-v4.1-flash-free";

/// The agents a ladder may use, in the order they are tried after the person's pick. Free is a route and Web
/// is a seat, so neither is here; opencode is listed for chat (a plain run on its own config), while heal
/// reaches it through its free model.
pub const AGENT_ORDER: [DriverKind; 5] = [
    DriverKind::Claude,
    DriverKind::Codex,
    DriverKind::Agy,
    DriverKind::Opencode,
    DriverKind::Hermes,
];

/// How long one sign-in or model probe may take.
const PROBE_SECS: u64 = 15;

/// One step down the ladder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Rung {
    /// A free route: Claude Code's CLI pointed at the route's proxy.
    Route(Brain),
    /// An installed code agent, on its own sign-in and settings.
    Agent(DriverKind),
    /// Opencode on a free model (`opencode run -m <model>`): needs no sign-in.
    OpencodeFree(String),
    /// A signed-in chat site with an adapter (its seat id). Chat only.
    Seat(String),
}

/// What [`pick_brain`] decides from. Built by [`gather`] (or by hand in a test).
#[derive(Debug, Clone, Default)]
pub struct BrainInputs {
    /// The person's pick (Settings → driver, or their profile's); `Free` puts the free routes first.
    pub pick: Option<DriverKind>,
    pub installed: Vec<DriverKind>,
    /// The installed drivers whose own sign-in is good.
    pub signed_in: Vec<DriverKind>,
    /// The free model opencode would run, when opencode is installed.
    pub opencode_free: Option<String>,
    /// The free routes that are ready.
    pub routes: Vec<Brain>,
    /// Private work (client data): runs on Claude with the person's own sign-in or not at all.
    pub private: bool,
}

/// The rungs to try, in order. Pure.
#[must_use]
pub fn pick_brain(i: &BrainInputs) -> Vec<Rung> {
    if i.private {
        return Vec::new();
    }
    // Opencode has no cheap sign-in probe: the person who picked it has set it up.
    let usable = |k: DriverKind| {
        AGENT_ORDER.contains(&k)
            && i.installed.contains(&k)
            && (i.signed_in.contains(&k) || (k == DriverKind::Opencode && i.pick == Some(k)))
    };
    let routes = || i.routes.iter().filter(|r| r.is_free()).map(|r| Rung::Route(*r));
    let mut out: Vec<Rung> = Vec::new();
    if i.pick == Some(DriverKind::Free) {
        out.extend(routes());
    }
    if let Some(p) = i.pick.filter(|p| usable(*p)) {
        out.push(Rung::Agent(p));
    }
    for k in AGENT_ORDER {
        if Some(k) != i.pick && usable(k) {
            out.push(Rung::Agent(k));
        }
    }
    if i.installed.contains(&DriverKind::Opencode) {
        out.push(Rung::OpencodeFree(i.opencode_free.clone().unwrap_or_else(|| OPENCODE_FREE_MODEL.to_owned())));
    }
    for rung in routes() {
        if !out.contains(&rung) {
            out.push(rung);
        }
    }
    out
}

/// The installed agents, in [`AGENT_ORDER`], without `exclude` (the driver that just failed). Pure.
#[must_use]
pub fn agent_rungs(installed: &[DriverKind], exclude: DriverKind) -> Vec<Rung> {
    AGENT_ORDER.into_iter().filter(|k| *k != exclude && installed.contains(k)).map(Rung::Agent).collect()
}

/// What a rung is called, for the UI and the logs.
#[must_use]
pub fn rung_name(rung: &Rung) -> String {
    match rung {
        Rung::Route(b) => b.label().to_owned(),
        Rung::Agent(k) => match k {
            DriverKind::Claude => "Claude",
            DriverKind::Codex => "Codex",
            DriverKind::Agy => "Agy",
            DriverKind::Opencode => "Opencode",
            DriverKind::Hermes => "Hermes",
            DriverKind::Free => "Free",
            DriverKind::Web => "Web",
        }
        .to_owned(),
        Rung::OpencodeFree(model) => format!("Opencode ({model})"),
        Rung::Seat(id) => id.clone(),
    }
}

// ---------------------------------------------------------------- the gate

/// An assistant line that is really the run failing: a gateway error or Claude being unavailable. Pure.
#[must_use]
pub fn rung_error_text(text: &str) -> bool {
    let t = text.trim_start();
    t.starts_with("API Error") || driver::classify_unavailable(t).is_some()
}

/// Holds a ladder rung's opening events until it is clear the rung is answering: a run that ends
/// before any text or tool use, with an error (or a failed result), failed, and nothing of it is shown, so the
/// next rung can try. Once something is shown the rung owns the answer: a later failure is the final one,
/// never a second answer. Pure.
#[derive(Debug, Default)]
pub struct RungGate {
    pub held: Vec<Event>,
    pub committed: bool,
    pub failure: Option<String>,
}

impl RungGate {
    /// Takes one event; returns what may be shown now.
    pub fn push(&mut self, event: Event) -> Vec<Event> {
        if self.committed {
            return vec![event];
        }
        match &event {
            // The CLI reports a gateway or sign-in failure as an assistant line ("API Error: 400 …"):
            // that is the rung failing, not its answer.
            Event::Text { text } if rung_error_text(text) => {
                self.failure = Some(text.trim().to_owned());
                self.held.push(event);
                return Vec::new();
            }
            Event::Text { text } if !text.trim().is_empty() => {}
            Event::Tool { .. } => {}
            Event::Error { message } => {
                self.failure = Some(message.clone());
                self.held.push(event);
                return Vec::new();
            }
            Event::Done { ok: false, result, .. } => {
                self.failure.get_or_insert_with(|| result.clone().unwrap_or_default());
                self.held.push(event);
                return Vec::new();
            }
            _ => {
                self.held.push(event);
                return Vec::new();
            }
        }
        self.committed = true;
        let mut out = std::mem::take(&mut self.held);
        out.push(event);
        out
    }

    /// The run is over. `Err(message)` when it failed before showing anything (the held events are
    /// dropped); `Ok(events)` is whatever was still held back.
    ///
    /// # Errors
    /// The failure message of a rung that never delivered an answer.
    pub fn finish(&mut self) -> Result<Vec<Event>, String> {
        match self.failure.take() {
            Some(message) if !self.committed => {
                self.held.clear();
                Err(message)
            }
            _ => Ok(std::mem::take(&mut self.held)),
        }
    }
}

// ---------------------------------------------------------------- what this computer says

/// Whether `claude auth status --json` output says signed in. Pure.
#[must_use]
pub fn parse_logged_in(out: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(out)
        .ok()
        .and_then(|v| v.get("loggedIn")?.as_bool())
        .unwrap_or(false)
}

/// The free model to run from `opencode models` output: the default when it is listed, else the first
/// `opencode/…` model whose id ends in `free`, else the default. Pure.
#[must_use]
pub fn free_model_from(models: &str) -> String {
    let free: Vec<&str> = models
        .lines()
        .map(str::trim)
        .filter(|l| l.starts_with("opencode/") && l.ends_with("free") && l.chars().all(|c| c.is_ascii_alphanumeric() || "/-._".contains(c)))
        .collect();
    if free.contains(&OPENCODE_FREE_MODEL) {
        return OPENCODE_FREE_MODEL.to_owned();
    }
    free.first().map_or_else(|| OPENCODE_FREE_MODEL.to_owned(), |m| (*m).to_owned())
}

/// Runs `program args` (no shell) with the installers' PATH, `PROBE_SECS` at most; `None` when it cannot
/// run or does not answer.
async fn probe(program: std::path::PathBuf, args: &[&str]) -> Option<std::process::Output> {
    let dirs = driver::search_dirs();
    let (program, lead) = driver::command_for_in(&program, &dirs);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    cmd.args(&lead)
        .args(args)
        .env("PATH", driver::run_path(&dirs))
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    tokio::time::timeout(Duration::from_secs(PROBE_SECS), cmd.output()).await.ok()?.ok()
}

/// Whether `kind`'s own sign-in is good. Claude: `claude auth status --json` says `loggedIn`; Codex:
/// `codex login status` exits 0; Agy and Hermes have no probe, so readiness' own step decides (a step the
/// state lists as failing is not signed in; no state reads as signed in and a failed run moves on); Opencode
/// and the rest are never "signed in" here (opencode free needs none). A failure of any kind is "no".
pub async fn signed_in(kind: DriverKind, installed: bool) -> bool {
    if !installed {
        return false;
    }
    let Some(bin) = driver::find_driver(kind, &driver::search_dirs()) else { return false };
    match kind {
        DriverKind::Claude => probe(bin, &["auth", "status", "--json"]).await.is_some_and(|o| parse_logged_in(&String::from_utf8_lossy(&o.stdout))),
        DriverKind::Codex => probe(bin, &["login", "status"]).await.is_some_and(|o| o.status.success()),
        DriverKind::Agy => !crate::readiness::step_failing("agy.eligible"),
        DriverKind::Hermes => !crate::readiness::step_failing("hermes.login"),
        DriverKind::Opencode | DriverKind::Free | DriverKind::Web => false,
    }
}

/// The free model opencode would run: `opencode models`, else the default.
async fn opencode_free_model() -> String {
    let Some(bin) = driver::find_driver(DriverKind::Opencode, &driver::search_dirs()) else {
        return OPENCODE_FREE_MODEL.to_owned();
    };
    probe(bin, &["models"]).await.map_or_else(|| OPENCODE_FREE_MODEL.to_owned(), |o| free_model_from(&String::from_utf8_lossy(&o.stdout)))
}

/// Routes that are installed with a key, in fallback order. Blocking work off the async thread.
pub async fn ready_routes() -> Vec<Brain> {
    tokio::task::spawn_blocking(|| super::view(&OsStore).map(|v| super::ready_fallbacks(&v.routes, super::pool_usable())).unwrap_or_default())
        .await
        .unwrap_or_default()
}

/// Reads this computer's facts into [`BrainInputs`]: what is installed, who is signed in (the probes run
/// together), opencode's free model and the ready routes.
pub async fn gather(pick: Option<DriverKind>, private: bool) -> BrainInputs {
    let installed: Vec<DriverKind> = tokio::task::spawn_blocking(|| driver::detect().into_iter().filter(|d| d.installed).map(|d| d.kind).collect())
        .await
        .unwrap_or_default();
    let has = |k: DriverKind| installed.contains(&k);
    let (claude, codex, agy, hermes, free_model, routes) = tokio::join!(
        signed_in(DriverKind::Claude, has(DriverKind::Claude)),
        signed_in(DriverKind::Codex, has(DriverKind::Codex)),
        signed_in(DriverKind::Agy, has(DriverKind::Agy)),
        signed_in(DriverKind::Hermes, has(DriverKind::Hermes)),
        async { if has(DriverKind::Opencode) { Some(opencode_free_model().await) } else { None } },
        ready_routes(),
    );
    let signed_in = [(DriverKind::Claude, claude), (DriverKind::Codex, codex), (DriverKind::Agy, agy), (DriverKind::Hermes, hermes)]
        .into_iter()
        .filter_map(|(k, ok)| ok.then_some(k))
        .collect();
    BrainInputs { pick, installed, signed_in, opencode_free: free_model, routes, private }
}

/// The ladder for this computer now: the person's pick from Settings, then the rest.
pub async fn rungs_now() -> Vec<Rung> {
    let pick = tokio::task::spawn_blocking(|| crate::settings::load_effective().ok().map(|s| s.driver)).await.ok().flatten();
    pick_brain(&gather(pick, false).await)
}

// ---------------------------------------------------------------- the command

/// A rung as the UI or a debug page sees it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "brain/types.ts")]
pub struct RungView {
    /// `agent`, `opencode-free` or `route`.
    pub kind: String,
    pub label: String,
    /// The driver that runs it.
    pub driver: DriverKind,
    /// The model, for opencode free.
    #[ts(optional)]
    pub model: Option<String>,
}

/// A rung's view (a seat has no place on this ladder, so it is `None`). Pure.
#[must_use]
pub fn rung_view(rung: &Rung) -> Option<RungView> {
    let label = rung_name(rung);
    Some(match rung {
        Rung::Agent(k) => RungView { kind: "agent".into(), label, driver: *k, model: None },
        Rung::OpencodeFree(m) => RungView { kind: "opencode-free".into(), label, driver: DriverKind::Opencode, model: Some(m.clone()) },
        Rung::Route(_) => RungView { kind: "route".into(), label, driver: DriverKind::Claude, model: None },
        Rung::Seat(_) => return None,
    })
}

/// `brain_ladder` — the brains this computer would try for a heal or an install repair, in order. Empty
/// means the scripts alone.
#[tauri::command]
pub async fn brain_ladder() -> Vec<RungView> {
    rungs_now().await.iter().filter_map(rung_view).collect()
}

#[cfg(test)]
#[path = "ladder_test.rs"]
mod tests;
