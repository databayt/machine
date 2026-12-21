use std::{
    sync::{Arc, LazyLock},
    time::Duration,
};

use super::{
    donor::{self, Ctl, Refused},
    model::{self, PoolList, RunningJob},
    queries::{evaluate, set_state, tool_paths},
};
use crate::{
    network::{
        api::{self, ApiError, HttpApi},
        resources::{self, RealProbe},
    },
    tasks::upload,
};

/// How often an eligible donor looks at the queue.
const POLL: Duration = Duration::from_secs(30);
/// One job at a time, and no status flicker while it runs.
static RUNNING: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(|| tokio::sync::Mutex::new(()));

/// One look at the queue: claim the first job that fits, and run it to its end.
async fn pass() {
    let Ok(_one) = RUNNING.try_lock() else { return };
    let Some((snap, status)) = evaluate().await else { return };
    let eligible = status.state == "eligible";
    set_state(|s| *s = status);
    if !eligible {
        return;
    }
    let Ok(api) = HttpApi::from_process() else { return };
    let list: PoolList = match api::get_json(&api, "/api/machine/pool").await {
        Ok(l) => l,
        Err(ApiError::NoToken) => {
            set_state(|s| {
                s.state = "waiting".into();
                s.reason = Some("no-token".into());
            });
            return;
        }
        Err(e) => {
            set_state(|s| s.last_error = Some(e.to_string()));
            return;
        }
    };
    for job in list.queue.iter().filter(|j| donor::job_fits(j, &snap).is_ok()) {
        match donor::claim(&api, &job.id).await {
            Ok(claimed) => {
                run_one(&api, claimed).await;
                return;
            }
            Err(Refused::Reason(r)) if r == "doctor" => {
                set_state(|s| {
                    s.state = "waiting".into();
                    s.reason = Some("doctor".into());
                });
                return;
            }
            Err(Refused::Reason(_)) => {}
            Err(Refused::Api(e)) => {
                set_state(|s| s.last_error = Some(e));
                return;
            }
        }
    }
}

async fn run_one(api: &HttpApi, claimed: model::Claimed) {
    let _busy = crate::health::busy(); // a silent update waits for the job
    let (id, kind) = (claimed.job.id.clone(), claimed.job.kind.clone());
    set_state(|s| {
        s.state = "running".into();
        s.reason = None;
        s.job = Some(RunningJob { id: id.clone(), kind, progress: 0.0 });
    });
    let ctl = Arc::new(Ctl::default());
    // The status line follows the run's progress.
    let follow = {
        let ctl = Arc::clone(&ctl);
        tokio::spawn(async move {
            while !ctl.finished.load(std::sync::atomic::Ordering::SeqCst) {
                tokio::time::sleep(Duration::from_secs(2)).await;
                set_state(|s| {
                    if let Some(j) = s.job.as_mut() {
                        j.progress = ctl.progress();
                    }
                });
            }
        })
    };
    let Ok(client) = upload::put_client() else { return };
    let finish = donor::run_claimed(api, &client, claimed, &tool_paths(), Arc::clone(&ctl), || resources::idle_secs(&RealProbe)).await;
    ctl.finished.store(true, std::sync::atomic::Ordering::SeqCst);
    let _ = follow.await;
    tracing::info!("pool job {id}: {finish:?}");
    set_state(|s| {
        s.job = None;
        s.state = "waiting".into();
        s.last_error = match finish {
            donor::Finish::Failed(e) => Some(e),
            _ => None,
        };
    });
}

pub(super) async fn background() {
    tokio::time::sleep(Duration::from_secs(20)).await;
    // A crash can leave a job folder behind; nothing runs yet, so clear them all.
    if let Some(root) = donor::pool_root() {
        let _ = std::fs::remove_dir_all(root);
    }
    let mut tick = tokio::time::interval(POLL);
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    loop {
        tick.tick().await;
        pass().await;
    }
}
