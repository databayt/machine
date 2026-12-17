//! `model::ladder` — the one ladder of brains that chat, heal and install climb.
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

pub use super::ladder_probe::{free_model_from, gather, parse_logged_in, ready_routes, rungs_now, signed_in};

use serde::Serialize;
use ts_rs::TS;

use super::Brain;
use crate::driver::{self, DriverKind, Event};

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
            DriverKind::Native => "Native",
        }
        .to_owned(),
        Rung::OpencodeFree(model) => format!("Opencode ({model})"),
        Rung::Seat(id) => id.clone(),
    }
}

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
    /// The streamed text held so far.
    pub draft: String,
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
            // Pieces wait until there is enough of them to tell an answer from a failure line.
            Event::Delta { text } => {
                if driver::may_be_unavailable(&mut self.draft, text) || rung_error_text(&self.draft) {
                    self.held.push(event);
                    return Vec::new();
                }
            }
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

/// A rung as the UI or a debug page sees it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "model/types.ts")]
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

#[cfg(test)]
#[path = "ladder_test.rs"]
mod tests;
