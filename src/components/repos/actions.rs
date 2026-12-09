use std::path::PathBuf;

use tauri::{
    AppHandle, Emitter, Runtime,
    ipc::{Channel, Invoke},
};

use super::{
    GITHUB_BASE, ROWS, SyncEvent, invalidate_rows,
    model::{MoveBlock, OrgRepoArg, RepoError, RepoMode, RepoRow, RootInfo, SweepReport},
    ops::{self, repos_root},
    org::org_with,
    root,
};
use crate::network::api::HttpApi;

/// Kun's own checkout, which a root move leaves where it is.
fn pinned_kun() -> PathBuf {
    crate::engine::kun_dir()
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, RepoError> + Send + 'static,
) -> Result<T, RepoError> {
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| RepoError::Git(e.to_string()))?
}

/// `list` — the org list TS passes in (or the profile's repos when it is empty) merged with what is
/// on disk. `fetch` refreshes ahead/behind from the network first. Rows may come from the last run's
/// snapshot; a changed answer follows as `repos://fresh` with `{ org, fetch, rows }` (`org`: this call
/// passed an org list).
#[tauri::command]
async fn list<R: Runtime>(app: AppHandle<R>, org: Vec<OrgRepoArg>, fetch: Option<bool>) -> Result<Vec<RepoRow>, RepoError> {
    let root = repos_root()?;
    let profile_repos = if org.is_empty() {
        crate::profile::current()
            .map(|r| r.profile.repos)
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    let fetch = fetch.unwrap_or(false);
    let key = format!("{}|{org:?}|{profile_repos:?}", root.display());
    let has_org = !org.is_empty();
    let (rows, _) = ROWS
        .get(
            &key,
            fetch,
            move |_| {
                let (root, org, profile_repos) = (root.clone(), org.clone(), profile_repos.clone());
                async move { blocking(move || Ok(ops::rows(&root, &org, &profile_repos, fetch))).await }
            },
            move |rows| {
                let _ = app.emit("repos://fresh", serde_json::json!({ "org": has_org, "fetch": fetch, "rows": rows }));
            },
        )
        .await?;
    Ok(rows)
}

/// `org` — the org repos and our references, live from kun (the Repos tab; `list` merges disk state in).
#[tauri::command]
async fn org() -> Result<serde_json::Value, RepoError> {
    org_with(&HttpApi::from_process().map_err(|e| RepoError::Api(e.to_string()))?).await
}

/// `clone` — `depth` is 50 when omitted, `0` for the full history. Progress streams over `channel`.
#[tauri::command]
async fn clone(
    name: String,
    depth: Option<u32>,
    channel: Channel<SyncEvent>,
) -> Result<(), RepoError> {
    let done = ops::clone_or_adopt_in(GITHUB_BASE, &repos_root()?, &name, depth, true, &mut |e| {
        let _ = channel.send(e);
    })
    .await;
    invalidate_rows();
    done
}

/// `pull` — `git pull --ff-only`, streaming progress.
#[tauri::command]
async fn pull(name: String, channel: Channel<SyncEvent>) -> Result<(), RepoError> {
    let done = ops::pull_in(&repos_root()?, &name, true, &mut |e| {
        let _ = channel.send(e);
    })
    .await;
    invalidate_rows();
    done
}

/// `set_mode` — `keep`, or `sprint` with the sprint's name.
#[tauri::command]
async fn set_mode(name: String, mode: RepoMode, sprint: Option<String>) -> Result<(), RepoError> {
    let root = repos_root()?;
    let done = blocking(move || ops::set_mode_in(&root, &name, mode, sprint)).await;
    invalidate_rows();
    done
}

/// `remove` — deletes the clone, or rejects with the typed list of what would be lost.
#[tauri::command]
async fn remove(name: String) -> Result<(), RepoError> {
    let root = repos_root()?;
    let done = blocking(move || ops::remove_in(&root, &name)).await;
    invalidate_rows();
    done
}

/// `set_remote` — only `https://github.com/databayt/<name>[.git]`.
#[tauri::command]
async fn set_remote(name: String, url: String) -> Result<(), RepoError> {
    let root = repos_root()?;
    let done = blocking(move || ops::set_remote_in(&root, &name, &url)).await;
    invalidate_rows();
    done
}

/// `open_remote` — the repo's GitHub URL; the page opens it.
#[tauri::command]
async fn open_remote(name: String) -> Result<String, RepoError> {
    let root = repos_root()?;
    blocking(move || ops::remote_url_in(&root, &name)).await
}

/// `sweep_sprint` — removes the clean, pushed sprint clones whose sprint is over.
#[tauri::command]
async fn sweep_sprint(current_sprint: String) -> Result<SweepReport, RepoError> {
    let root = repos_root()?;
    let done = blocking(move || ops::sweep_in(&root, &current_sprint)).await;
    invalidate_rows();
    done
}

/// `get_root` — where the clones live and how that was decided.
#[tauri::command]
async fn get_root() -> Result<RootInfo, RepoError> {
    let default = ops::default_root()?;
    let setting = ops::setting_file()?;
    blocking(move || Ok(root::info(&setting, ops::installer_file().as_deref(), &default))).await
}

/// `move_blockers` — the clones that would stop a move to `path` (unsaved work, a name already
/// there). Empty means the move is safe.
#[tauri::command]
async fn move_blockers(path: String) -> Result<Vec<MoveBlock>, RepoError> {
    let new = root::validate(std::path::Path::new(&path))?;
    let old = repos_root()?;
    blocking(move || root::move_blockers(&old, &new, Some(pinned_kun().as_path()))).await
}

/// `set_root` — switches the repos root. With `move_clones` the clones follow, but only when none
/// would lose work; without it they stay where they are and the new root starts empty (clones
/// already in it are adopted).
#[tauri::command]
async fn set_root(path: String, move_clones: bool) -> Result<RootInfo, RepoError> {
    let default = ops::default_root()?;
    let setting = ops::setting_file()?;
    let done = blocking(move || {
        root::set_root(
            &setting,
            ops::installer_file().as_deref(),
            &default,
            std::path::Path::new(&path),
            move_clones,
            Some(pinned_kun().as_path()),
        )
    })
    .await;
    invalidate_rows();
    done
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        list,
        org,
        clone,
        pull,
        set_mode,
        remove,
        set_remote,
        open_remote,
        sweep_sprint,
        get_root,
        move_blockers,
        set_root,
    ]
}
