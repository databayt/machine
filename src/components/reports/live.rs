//! The loop as the report service holds it, read once a tick: the config every machine judges by, the shared pause and the work of
//! every machine. A computer that cannot read it judges nothing and acts on nothing that minute. The last config is kept in
//! `loop.json` for display only: nothing is judged from it.

use std::path::{Path, PathBuf};

use super::{
    config::{self, Config},
    github::login as gh_login,
    service::{Service, ServiceError},
    state::{self, Pause},
    wire::{pause_of, valid_by},
    work::{self, Work},
};

/// What reading the loop came to.
pub enum Opened {
    /// This computer has no credential, its department may not read reports, or the loop is switched off: quietly nothing.
    Off,
    /// The service could not be read: nothing is judged and nothing acts this minute.
    Down(String),
    On(Box<Live>),
}

pub struct Live {
    pub svc: Service,
    pub cfg: Config,
    pub paused: Option<Pause>,
    /// The work of every machine, as the service holds it.
    pub work: Vec<Work>,
    /// This machine's login: who a claim, a pause and a fix run name.
    pub login: String,
    pub home: PathBuf,
}

impl Live {
    #[must_use]
    pub fn dir(&self) -> PathBuf {
        state::dir_in(&self.home)
    }

    #[must_use]
    pub fn log_path(&self) -> PathBuf {
        config::log_path(&self.home)
    }
}

fn cache_path(dir: &Path) -> PathBuf {
    dir.join("loop.json")
}

/// The config the service gave last time, for the screen to show while the service cannot be read.
#[must_use]
pub fn cached(dir: &Path) -> Option<Config> {
    config::from_value(&serde_json::from_str(&std::fs::read_to_string(cache_path(dir)).ok()?).ok()?)
}

fn remember(dir: &Path, config: &serde_json::Value) {
    if std::fs::create_dir_all(dir).is_ok() {
        let _ = std::fs::write(cache_path(dir), config.to_string());
    }
}

/// This machine's login: the one saved in Settings, else the signed-in `gh`.
pub async fn machine_login() -> Option<String> {
    let saved = crate::settings::load().map(|s| s.login).unwrap_or_default();
    if valid_by(&saved) {
        return Some(saved);
    }
    gh_login().await.ok().filter(|l| valid_by(l))
}

/// Connects and reads the loop.
pub async fn open() -> Opened {
    let Some(home) = config::home() else { return Opened::Down("no home folder".into()) };
    let Some(svc) = Service::connect().await else { return Opened::Off };
    let Some(login) = machine_login().await else { return Opened::Down("this computer has no login".into()) };
    read(svc, home, login).await
}

/// Reads the loop through a connected client.
pub async fn read(svc: Service, home: PathBuf, login: String) -> Opened {
    let raw = match svc.loop_state().await {
        Ok(raw) => raw,
        Err(ServiceError::Forbidden | ServiceError::NoKey) => return Opened::Off,
        Err(e) => return Opened::Down(e.to_string()),
    };
    let Some(config) = raw.config.as_ref() else { return Opened::Off };
    remember(&state::dir_in(&home), config);
    let Some(cfg) = config::from_value(config) else { return Opened::Off };
    let paused = raw.paused.as_ref().and_then(pause_of);
    Opened::On(Box::new(Live { svc, cfg, paused, work: work::from_service(&raw.work), login, home }))
}
