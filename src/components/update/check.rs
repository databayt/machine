use std::time::Duration;

use tauri::{AppHandle, Runtime};
use tauri_plugin_updater::UpdaterExt;

use super::{
    staging::is_staged,
    types::{UpdateInfo, UpdaterError},
};

/// The last good `update_check` answer: 10 minutes in memory, and on disk keyed by the running version
/// (a snapshot from before an update never offers the version just installed). A launch answers from
/// the snapshot at once and re-checks behind it, emitting `update://fresh` (an `Option<UpdateInfo>`,
/// null when none) if the answer changed. A failed check is never kept; `update_install` ignores it.
pub(super) static CHECKED: crate::ttl::swr::Swr<String, Option<UpdateInfo>> =
    crate::ttl::swr::Swr::new("update_check", CHECK_TTL);

const CHECK_TTL: Duration = Duration::from_mins(10);

/// `staged` can change after the check (the background pass installs it): read it fresh.
pub(super) fn with_staged(answer: Option<UpdateInfo>) -> Option<UpdateInfo> {
    answer.map(|u| UpdateInfo {
        staged: is_staged(&u.version),
        ..u
    })
}

pub(super) async fn check_now<R: Runtime>(app: &AppHandle<R>) -> Result<Option<UpdateInfo>, UpdaterError> {
    let updater = app
        .updater()
        .map_err(|e| UpdaterError::Check(e.to_string()))?;
    let found = updater
        .check()
        .await
        .map_err(|e| UpdaterError::Check(e.to_string()))?;
    Ok(found.map(|u| UpdateInfo {
        staged: is_staged(&u.version),
        version: u.version,
        current: u.current_version,
        notes: u.body,
    }))
}
