//! caller — what the app's bus knows about a chat that asks several agents itself (`door/panel.rs`), with no agent process of its own.

use crate::{
    door::bus::RunRecord,
    driver::{DriverKind, PermissionMode},
    pack::{self, DataClass, PackError},
    profile, settings,
};

use super::{
    class::held_class,
    code::code_clone,
    repo::validate_repo,
    session::department_for,
    setup::workspace_of,
    types::ChatError,
};

/// The chat's own record: read only, in the folder its runs work in. `cited` (a client's record is in the chat) can raise it to
/// private, never lower it; the class itself comes from kun's files.
pub(crate) async fn chat_record(job_id: &str, repo: Option<String>, department: Option<&str>, cited: bool) -> Result<RunRecord, ChatError> {
    let lost = |e: String| ChatError::Pack(PackError::Profile(e));
    let settings = settings::load()?;
    let resolved = profile::current()?;
    let dept = department_for(&resolved.profile, &settings.department, department);
    let (class, _) = held_class(&dept, None, false, cited).await?;
    let workspace = workspace_of(&resolved).await?;
    let root = crate::repos::repos_root().map_err(|e| lost(e.to_string()))?;
    let locked = resolved.driver_locked.then_some(resolved.profile.driver);
    let cwd = tokio::task::spawn_blocking({
        let workspace = workspace.clone();
        move || -> Result<String, ChatError> {
            let repo = validate_repo(repo.as_deref(), &root, &resolved.profile)?;
            // The clone is Claude's code folder; a read-only run of any agent reads the same one.
            if let Some(dir) = repo.and_then(|r| code_clone(&resolved, DriverKind::Claude, Some(&r), false, &root)) {
                return Ok(dir.display().to_string());
            }
            Ok(match workspace {
                Some((dir, _)) => dir,
                None => pack::workdir(&dept)?.display().to_string(),
            })
        }
    })
    .await
    .map_err(|e| lost(e.to_string()))??;
    Ok(RunRecord {
        job_id: job_id.to_owned(),
        root_job: job_id.to_owned(),
        private: class == DataClass::Private,
        mode: PermissionMode::ReadOnly,
        driver: DriverKind::Claude,
        route: settings.brain,
        locked,
        settings: workspace.filter(|(dir, _)| *dir == cwd).map(|(_, file)| file),
        cwd,
        depth: 0,
    })
}
