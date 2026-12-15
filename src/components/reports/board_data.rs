//! What the board reads: the loop (config, pause, every machine's work), the service's queue of the last 30 days, the open GitHub
//! reports, the judge log and the work files. Each source that cannot be read is named in `errors` and the rest still show.

use super::{
    config::{self, Config},
    github::open_reports,
    live::{self, Live, Opened},
    log,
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
    /// This computer's work files and the service's work, newest wins.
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
    let local = work::read_all(&dir);
    out.log = log::read(&config::log_path(&home));
    match live::open().await {
        Opened::On(l) => fill(&mut out, &l, local).await,
        Opened::Off => out.work = local,
        Opened::Down(why) => {
            // The screen keeps what it last knew; nothing is judged from it.
            out.errors.push(why);
            out.cfg = live::cached(&dir);
            out.work = local;
        }
    }
    out
}

async fn fill(out: &mut Loaded, l: &Live, local: Vec<Work>) {
    out.cfg = Some(l.cfg.clone());
    out.paused.clone_from(&l.paused);
    out.work = work::merge(local, l.work.clone());
    match l.svc.queue_all(state::now().saturating_sub(DAYS * 86_400), false).await {
        Ok(r) => out.remote = r,
        Err(e) => out.errors.push(e.to_string()),
    }
    let (issues, errors) = open_reports(&l.cfg.all_repos()).await;
    out.issues = issues;
    out.errors.extend(errors);
}
