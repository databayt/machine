use tauri::ipc::Channel;

use super::{
    cards,
    catalog::{self, Scope},
    config::OWNER,
    fix,
    heal,
    lock::acquire_person,
    model::{self, FixKind, FixOutcome, Mode, ReadinessError, RunEvent, RunSummary, UninstallOutcome},
    repair::{agent_run, heal_run},
    run,
    state::load_all,
    uninstall,
};

pub(super) async fn card_health() -> Result<Vec<model::CardHealth>, ReadinessError> {
    tokio::task::spawn_blocking(|| {
        let (catalog, state) = load_all();
        let Some(catalog) = catalog else {
            return Ok(Vec::new());
        };
        let seats: Vec<String> = crate::brainstorm::seat_infos().into_iter().filter(|s| s.adapter).map(|s| s.id).collect();
        Ok(cards::card_view(&catalog, state.as_ref(), &Scope::current(), &crate::agents::lanes_ready(), &seats))
    })
    .await
    .map_err(|e| ReadinessError::Other(e.to_string()))?
}

pub(super) async fn run_mode(
    mode: Mode,
    only: Option<Vec<String>>,
    channel: Channel<RunEvent>,
) -> Result<RunSummary, ReadinessError> {
    if mode == Mode::Uninstall {
        return Err(ReadinessError::Invalid(
            "uninstalling goes through readiness_uninstall",
        ));
    }
    let _guard = acquire_person().await?;
    let scope = tokio::task::spawn_blocking(Scope::current)
        .await
        .map_err(|e| ReadinessError::Other(e.to_string()))?;
    run::provision(
        &crate::engine::kun_dir(),
        mode,
        &only.unwrap_or_default(),
        &scope,
        &mut |e| {
            let _ = channel.send(e);
        },
    )
    .await
}

pub(super) async fn uninstall_steps(
    ids: Vec<String>,
    channel: Channel<RunEvent>,
) -> Result<UninstallOutcome, ReadinessError> {
    if ids.is_empty() {
        return Err(ReadinessError::Invalid("nothing to uninstall"));
    }
    if let Some(bad) = ids.iter().find(|i| !catalog::valid_id(i)) {
        return Err(ReadinessError::BadId(bad.clone()));
    }
    let mut only: Vec<String> = Vec::with_capacity(ids.len());
    for id in ids {
        if !only.contains(&id) {
            only.push(id);
        }
    }
    let _guard = acquire_person().await?;
    let scope = tokio::task::spawn_blocking(Scope::current)
        .await
        .map_err(|e| ReadinessError::Other(e.to_string()))?;
    let kun = crate::engine::kun_dir();
    let mut seen: Vec<RunEvent> = Vec::new();
    let summary = run::provision(&kun, Mode::Uninstall, &only, &scope, &mut |e| {
        seen.push(e.clone());
        let _ = channel.send(e);
    })
    .await?;
    let catalog = catalog::load(&kun).ok();
    Ok(uninstall::outcome(
        &only,
        &seen,
        catalog.as_ref(),
        summary.cancelled,
    ))
}

pub(super) async fn fix_step(
    id: String,
    channel: Channel<RunEvent>,
) -> Result<FixOutcome, ReadinessError> {
    if !catalog::valid_id(&id) {
        return Err(ReadinessError::BadId(id));
    }
    let kun = crate::engine::kun_dir();
    let catalog = catalog::load(&kun)?;
    let step = catalog
        .steps
        .iter()
        .find(|s| s.id == id)
        .ok_or_else(|| ReadinessError::UnknownStep(id.clone()))?;
    let kind = step.fix.as_ref().map_or(FixKind::Auto, |f| f.kind);
    let done = |message: Option<String>| FixOutcome {
        kind,
        ok: true,
        message,
        command: None,
    };
    match fix::plan(fix::LineShell::host(), step, &kun)? {
        fix::Action::Provision(only) => {
            let _guard = acquire_person().await?;
            let scope = tokio::task::spawn_blocking(Scope::current)
                .await
                .map_err(|e| ReadinessError::Other(e.to_string()))?;
            let summary = run::provision(
                &kun,
                Mode::Complete,
                std::slice::from_ref(&only),
                &scope,
                &mut |e| {
                    let _ = channel.send(e);
                },
            )
            .await?;
            let failed = summary.failing.contains(&only);
            Ok(FixOutcome {
                kind,
                ok: !failed && !summary.cancelled,
                message: failed.then(|| "still failing after the fix".to_owned()),
                command: None,
            })
        }
        fix::Action::Terminal(line) => {
            let note = step.fix.as_ref().and_then(|f| f.message.clone());
            Ok(fix::terminal_outcome(kind, note, &line))
        }
        fix::Action::Link(url) => {
            fix::open_link(&url).await?;
            Ok(done(None))
        }
        fix::Action::Request(text) => {
            let api = crate::network::api::HttpApi::from_process()
                .map_err(|e| ReadinessError::Other(e.to_string()))?;
            crate::network::send_with(
                &api,
                OWNER,
                crate::network::model::MessageKind::Note,
                &text,
                None,
            )
            .await
            .map_err(|e| ReadinessError::Other(e.to_string()))?;
            Ok(done(Some(format!("sent to {OWNER}"))))
        }
    }
}

pub(super) async fn heal_steps(
    ids: Vec<String>,
    channel: Channel<crate::driver::Event>,
) -> Result<(), ReadinessError> {
    if ids.is_empty() {
        return Err(ReadinessError::Invalid("nothing to heal"));
    }
    if let Some(bad) = ids.iter().find(|i| !catalog::valid_id(i)) {
        return Err(ReadinessError::BadId(bad.clone()));
    }
    // Read-and-confirm steps are the person's: the agent is never asked to do them.
    let ids: Vec<String> = match catalog::load(&crate::engine::kun_dir()) {
        Ok(c) => ids.into_iter().filter(|i| !heal::is_ack(&c, i)).collect(),
        Err(_) => ids,
    };
    if ids.is_empty() {
        return Err(ReadinessError::Invalid("nothing to heal"));
    }
    let _guard = acquire_person().await?;
    heal_run(&ids, |e| {
        let _ = channel.send(e);
    })
    .await
}

/// One agent run of a feature's own prompt (the accounts view), under the same one-run lock as every readiness
/// run: it works in the kun folder, so it must not overlap a provision run or a heal. Returns the brain that answered.
///
/// # Errors
/// Another run holds the lock, no agent can run here, or the run failed.
pub async fn run_agent(
    prompt: &str,
    timeout_secs: u32,
    channel: Channel<crate::driver::Event>,
) -> Result<String, ReadinessError> {
    let _guard = acquire_person().await?;
    agent_run(prompt, timeout_secs, |e| {
        let _ = channel.send(e);
    })
    .await
}
