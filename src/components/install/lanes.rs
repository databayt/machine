use std::{
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

use tauri::{AppHandle, Runtime};

use super::{
    config::{BOOTSTRAP_LIMIT, BRAIN_LIMIT, GITHUB_TASK, PRIVILEGED_LIMIT},
    parse::parse_line,
    plan::{Os, brain_command, nonce, privileged_command, privileged_log_path, user_command},
    process::{run_lines, tail_log},
    repair::Hub,
    run::{current_user, mark_done, publish, publish_from, run_state},
    tasks::{TaskJob, Tasks, task_for_driver},
    types::{InstallEvent, Pick, Stage},
    validation::clip,
};

/// The brain lane: `brain-*.sh <pick>` as the person. A failure here is a row, never the end of the install
/// (opencode is the floor; the pick is a bonus).
pub(super) async fn brain_lane<R: Runtime>(app: AppHandle<R>, root: PathBuf, os: Os, pick: Pick, tasks: Tasks<R>, hub: Arc<Hub<R>>) {
    let Some((program, args)) = brain_command(os, &root, pick) else {
        publish_from(&app, "brain", &InstallEvent::StepFail { id: "brain".to_owned(), message: "The AI helper script has no usable path.".to_owned() });
        return;
    };
    let app2 = app.clone();
    let tasks2 = tasks.clone();
    let ended = tokio::time::timeout(
        BRAIN_LIMIT,
        run_lines(&program, &args, move |line| {
            hub.log(line);
            let Some(event) = parse_line(line) else { return false };
            let event = match event {
                // The brain's own end is not the install's: it is one row.
                InstallEvent::Failed { message } => InstallEvent::StepFail { id: "brain".to_owned(), message },
                InstallEvent::Done | InstallEvent::GhCode { .. } | InstallEvent::GhDone { .. } | InstallEvent::Org { .. } => return true,
                e => e,
            };
            match &event {
                InstallEvent::Auth { task, url, code } => tasks2.start(TaskJob::auth(task, url, code.as_deref())),
                InstallEvent::BrainReady { driver } => {
                    if let Some(t) = task_for_driver(driver) {
                        tasks2.stop(t);
                    }
                }
                InstallEvent::StepFail { id, .. } => {
                    if let Some(t) = id.strip_prefix("brain.").and_then(task_for_driver) {
                        tasks2.stop(t);
                    }
                }
                _ => {}
            }
            hub.on_event(&event);
            publish_from(&app2, "brain", &event);
            true
        }),
    )
    .await;
    match ended {
        Ok(Ok(e)) if !e.success => {
            let what = if e.tail.is_empty() { format!("exit code {}", e.code.map_or_else(|| "none".to_owned(), |c| c.to_string())) } else { e.tail };
            publish_from(&app, "brain", &InstallEvent::StepFail { id: "brain".to_owned(), message: format!("The AI helper stopped: {what}") });
        }
        Ok(Ok(_)) => {}
        Ok(Err(message)) => publish_from(&app, "brain", &InstallEvent::StepFail { id: "brain".to_owned(), message }),
        Err(_) => publish_from(&app, "brain", &InstallEvent::StepFail { id: "brain".to_owned(), message: "The AI helper sign-in took too long.".to_owned() }),
    }
    tasks.stop_all_brain();
    mark_done("brain");
}
/// The privileged lane. `Ok` when it ended well or there was none; on `Err` the failure is published.
pub(super) async fn privileged_lane<R: Runtime>(app: AppHandle<R>, os: Os, hub: Arc<Hub<R>>) -> Result<(), ()> {
    if let Some(user) = current_user()
        && let log = privileged_log_path(&std::env::temp_dir(), &nonce())
        && let Some((program, args)) = privileged_command(os, &user, &log)
    {
        publish(&app, &InstallEvent::Stage { stage: Stage::Privileged });
        // Root writes the log into a folder it creates fresh (see `privileged_shell`); the app only reads it,
        // tailing it for live lines while the password dialog's command blocks (`osascript` answers at the end).
        let done = Arc::new(AtomicBool::new(false));
        let tailer = tokio::spawn(tail_log(app.clone(), log.clone(), done.clone(), hub));
        let ended = tokio::time::timeout(PRIVILEGED_LIMIT, run_lines(&program, &args, |_| false)).await;
        done.store(true, Ordering::SeqCst);
        let log_tail = tailer.await.unwrap_or_default();
        match ended {
            Ok(Ok(e)) if e.success => {}
            Ok(Ok(e)) => {
                let tail = if log_tail.is_empty() { e.tail } else { format!("{}\n{}", log_tail, e.tail) };
                // The script itself may have said why (`FAILED:` is already published from the log).
                if run_state().snap.stage != Stage::Failed {
                    publish(&app, &InstallEvent::Failed { message: privileged_failure(&tail) });
                }
                return Err(());
            }
            Ok(Err(message)) => {
                publish(&app, &InstallEvent::Failed { message });
                return Err(());
            }
            Err(_) => {
                publish(&app, &InstallEvent::Failed { message: "The password step took too long.".to_owned() });
                return Err(());
            }
        }
        // A root script that printed FAILED but exited 0 must not go on.
        if run_state().snap.stage == Stage::Failed {
            return Err(());
        }
        mark_done("privileged");
        Ok(())
    } else if !matches!(os, Os::Windows) {
        publish(&app, &InstallEvent::Failed { message: "Could not tell which user to set up.".to_owned() });
        Err(())
    } else {
        Ok(())
    }
}
/// The user lane: the bootstrap. `Ok(true)` when it ended well and said `DONE` (the caller publishes it once the
/// brain lane is over too); a failure is published here.
pub(super) async fn user_lane<R: Runtime>(app: AppHandle<R>, root: &Path, os: Os, tasks: Tasks<R>, hub: Arc<Hub<R>>) -> bool {
    publish(&app, &InstallEvent::Stage { stage: Stage::Bootstrap });
    let Some((program, args)) = user_command(os, root) else {
        publish(&app, &InstallEvent::Failed { message: "The install script has no usable path.".to_owned() });
        return false;
    };
    let finished = Arc::new(AtomicBool::new(false));
    let ended = {
        let app2 = app.clone();
        let tasks = tasks.clone();
        let finished = finished.clone();
        tokio::time::timeout(
            BOOTSTRAP_LIMIT,
            run_lines(&program, &args, move |line| {
                hub.log(line);
                let Some(event) = parse_line(line) else { return false };
                match &event {
                    InstallEvent::GhCode { code } => tasks.start(TaskJob::github(code)),
                    InstallEvent::GhDone { .. } => tasks.stop(GITHUB_TASK),
                    InstallEvent::Done => {
                        // `DONE` is published once, after the AI helper's sign-in is over too.
                        finished.store(true, Ordering::SeqCst);
                        return true;
                    }
                    InstallEvent::Failed { .. } => finished.store(true, Ordering::SeqCst),
                    _ => {}
                }
                hub.on_event(&event);
                publish_from(&app2, "user", &event);
                true
            }),
        )
        .await
    };
    tasks.stop(GITHUB_TASK);
    let failed = run_state().snap.stage == Stage::Failed;
    let finished = finished.load(Ordering::SeqCst);
    match ended {
        Ok(Ok(e)) => {
            if failed {
                // `FAILED:` already said why.
            } else if e.success && finished {
                return true;
            } else if e.success {
                publish(&app, &InstallEvent::Failed { message: "The install ended without saying it was done.".to_owned() });
            } else {
                let what = if e.tail.is_empty() { format!("exit code {}", e.code.map_or_else(|| "none".to_owned(), |c| c.to_string())) } else { e.tail };
                publish(&app, &InstallEvent::Failed { message: format!("The install stopped: {what}") });
            }
        }
        Ok(Err(message)) => publish(&app, &InstallEvent::Failed { message }),
        Err(_) => publish(&app, &InstallEvent::Failed { message: "The install took too long.".to_owned() }),
    }
    false
}
/// Why the password step failed, in a line: a cancelled dialog is not an error to dig into.
#[must_use]
pub fn privileged_failure(tail: &str) -> String {
    let lower = tail.to_lowercase();
    if lower.contains("-128") || lower.contains("user canceled") || lower.contains("user cancelled") || lower.contains("dismissed") {
        "The password step was cancelled.".to_owned()
    } else if tail.trim().is_empty() {
        "The password step did not finish.".to_owned()
    } else {
        format!("The password step failed: {}", clip(tail, 300))
    }
}
