//! What the board reads: the service's queue of the last 30 days, the open GitHub reports, the judge log and the work files. Each
//! source that cannot be read is named in `errors` and the rest still show.

use super::{
    config::{self, Config},
    github::open_reports,
    log,
    service::Service,
    state::{self, Pause},
    types::{Issue, Line},
    wire::Remote,
    work::{self, Work},
};

const DAYS: u64 = 30;

#[derive(Default)]
pub(super) struct Loaded {
    pub cfg: Option<Config>,
    pub remote: Vec<Remote>,
    pub issues: Vec<Issue>,
    pub log: Vec<Line>,
    pub work: Vec<Work>,
    pub paused: Option<Pause>,
    pub errors: Vec<String>,
}

pub(super) async fn load() -> Loaded {
    let mut out = Loaded::default();
    let Some(home) = config::home() else {
        out.errors.push("no home folder".into());
        return out;
    };
    let dir = state::dir_in(&home);
    out.paused = state::pause_read(&dir);
    out.work = work::read_all(&dir);
    out.log = log::read(&config::log_path(&home));
    out.cfg = config::load().map(|(c, _)| c);
    if let Some(svc) = Service::connect().await {
        match svc.queue_all(state::now().saturating_sub(DAYS * 86_400), false).await {
            Ok(r) => out.remote = r,
            Err(e) => out.errors.push(e.to_string()),
        }
    }
    if let Some(cfg) = &out.cfg {
        let (issues, errors) = open_reports(&cfg.all_repos()).await;
        out.issues = issues;
        out.errors.extend(errors);
    }
    out
}
