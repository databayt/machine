use std::sync::Arc;

use tauri::{AppHandle, Runtime};
use tokio::sync::Notify;

use super::{
    config::ALL_TASKS,
    fetch::fetch_all,
    lanes::{brain_lane, privileged_lane, user_lane},
    plan::{Lane, Os, fetch_plan, run_plan},
    repair::Hub,
    run::{publish, run_state},
    tasks::Tasks,
    types::{InstallEvent, Pick, Stage},
};
use crate::brainstorm;

/// Settings keep the pick as the driver; `none` keeps opencode, the free one.
fn store_pick(pick: Pick) {
    let Ok(dir) = crate::pack::machine_dir() else { return };
    let mut settings = crate::settings::load_in(&dir).unwrap_or_default();
    settings.driver = pick.driver();
    if let Err(e) = crate::settings::save_in(&dir, settings) {
        tracing::debug!("could not save the driver: {e}");
    }
}
/// Runs the whole install. Every outcome is published as an event.
async fn install_run<R: Runtime>(app: AppHandle<R>, pick: Pick) {
    let Ok(machine) = crate::pack::machine_dir() else {
        publish(&app, &InstallEvent::Failed { message: "This computer has no home folder.".to_owned() });
        return;
    };
    let root = machine.join("bootstrap");
    let os = Os::current();
    crate::setup::repairs_reset();
    store_pick(pick);
    let hub = Hub::new(app.clone());
    let tasks = Tasks::new(app.clone(), root.clone());

    publish(&app, &InstallEvent::Stage { stage: Stage::Fetching });
    if let Err(message) = fetch_all(&fetch_plan(os, &root)).await {
        publish(&app, &InstallEvent::Failed { message });
        return;
    }

    let plan = run_plan(os, run_state().saved.done.contains("privileged"));
    // The brain and the password step start together; the bootstrap follows the password step.
    let brain = brain_lane(app.clone(), root.clone(), os, pick, tasks.clone(), hub.clone());
    let chain = {
        let (app, root, tasks, hub) = (app.clone(), root.clone(), tasks.clone(), hub.clone());
        let privileged = plan.parallel.contains(&Lane::Privileged);
        async move {
            if privileged && privileged_lane(app.clone(), os, hub.clone()).await.is_err() {
                return false;
            }
            user_lane(app, &root, os, tasks, hub).await
        }
    };
    tokio::pin!(brain, chain);
    let mut brain_over = false;
    let ok = loop {
        tokio::select! {
            () = &mut brain, if !brain_over => brain_over = true,
            ok = &mut chain => break ok,
        }
    };
    if !ok {
        // The failure is published; the brain's sign-in is dropped with this function (its group is killed).
        return;
    }
    if !brain_over {
        brain.await;
    }
    publish(&app, &InstallEvent::Done);
    tauri::async_runtime::spawn(crate::setup::after_install(app.clone()));
}
/// Runs [`install_run`] until it ends or is cancelled, then leaves nothing running.
pub(super) async fn install_supervised<R: Runtime>(app: AppHandle<R>, pick: Pick, cancel: Arc<Notify>) {
    tokio::select! {
        () = install_run(app.clone(), pick) => {}
        () = cancel.notified() => publish(&app, &InstallEvent::Failed { message: "Cancelled.".to_owned() }),
    }
    for id in ALL_TASKS {
        brainstorm::close_task(&app, id);
    }
    let mut run = run_state();
    run.cancel = None;
    run.snap.running = false;
}
