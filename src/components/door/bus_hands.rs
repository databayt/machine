use std::path::{Path, PathBuf};

use tokio::process::Command;

use super::{
    bus_parse::{agent_id, agent_name},
    bus_picture::{ImageJob, ImageOutcome, hub_picture, image_script, parse_image_stdout, run_script},
    config::{AGENTS, HUB_SEAT, IMAGE_LIMIT, IMAGE_SEATS},
};
use crate::driver::{self, DriverKind, Event, Job};

/// What starts an agent and a picture: the real processes in the app, a stand-in in tests.
pub trait Runner: Send + Sync + 'static {
    /// Whether the agent is installed here.
    fn available(&self, kind: DriverKind) -> bool;
    /// Whether the web seats can draw here (macOS, kun's script, node).
    fn images_ready(&self) -> bool;
    /// Whether the paid seat can draw: this computer is signed in to kun.
    fn hub_ready(&self) -> impl std::future::Future<Output = bool> + Send;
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

    async fn hub_ready(&self) -> bool {
        tokio::task::spawn_blocking(crate::network::picture::signed_in).await.unwrap_or(false)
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
        if job.seat == HUB_SEAT {
            return hub_picture(job).await;
        }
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
    let _ = crate::brainstorm::seats::write_private(&dir.join("targets.json"), body.as_bytes());
}
