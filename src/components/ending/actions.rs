use tauri::{Runtime, ipc::Invoke};

use super::{
    file,
    registry::runs,
    types::{Draft, Ending, EndingError, Filed, Same},
    verify,
};

fn failed(e: &impl ToString) -> EndingError {
    EndingError::Failed(e.to_string())
}

/// `ending_close` — how run `job` ended; none when it left nothing behind. Asked again, it answers the same.
#[tauri::command]
async fn ending_close(job: String) -> Option<Ending> {
    if let Some(e) = runs().ended(&job) {
        return Some(e);
    }
    let (fold, private) = runs().take(&job)?;
    let ending = tauri::async_runtime::spawn_blocking(move || verify::ending(&fold, &crate::repos::local_dirs(), private).map(|e| (e, fold.edits))).await.ok().flatten()?;
    let (ending, edits) = ending;
    runs().keep(&job, &ending, edits);
    Some(ending)
}

/// `ending_diff` — what run `job` changed in the file at `index` of its card.
#[tauri::command]
async fn ending_diff(job: String, index: usize) -> Result<String, EndingError> {
    let (edits, paths) = runs().edits(&job)?;
    let path = paths.get(index).ok_or(EndingError::Gone)?;
    Ok(edits.diff(path))
}

/// `ending_undo` — puts every file on the card back as it was before run `job`, or none when one of them changed since.
#[tauri::command]
async fn ending_undo(job: String) -> Result<(), EndingError> {
    let (edits, paths) = runs().edits(&job)?;
    runs().claim_undo(&job)?;
    let done = tauri::async_runtime::spawn_blocking(move || edits.undo(&paths)).await.unwrap_or_else(|e| Err(failed(&e)));
    runs().undone(&job, done.is_ok());
    done
}

/// `ending_draft` — what filing open item `index` would send, and the issues that may already say it. Nothing is sent.
#[tauri::command]
async fn ending_draft(job: String, index: usize) -> Result<Draft, EndingError> {
    let (item, repo) = runs().item(&job, index)?;
    let read = || {
        let team = std::fs::read_to_string(crate::engine::kun_dir().join("departments/team.json")).unwrap_or_default();
        let repos: Vec<String> = crate::repos::local_dirs().iter().filter_map(|d| d.file_name()).map(|n| n.to_string_lossy().into_owned()).collect();
        (file::owners_of(&team), repos, crate::settings::load().map(|s| s.login).unwrap_or_default())
    };
    let (owners, repos, me) = tauri::async_runtime::spawn_blocking(read).await.map_err(|e| failed(&e))?;
    // A search that fails says nothing about duplicates; the script looks for the same issue again when it files.
    let found = crate::tasks::ghissues::find_issue_by_text(&item, None).await.unwrap_or_default();
    let same = found.into_iter().take(3).map(|f| Same { url: f.url, title: f.title }).collect();
    let repo = repo.filter(|r| repos.contains(r)).or_else(|| repos.iter().find(|r| *r == "kun").cloned()).or_else(|| repos.first().cloned()).unwrap_or_else(|| "kun".to_owned());
    let owner = owners.iter().find(|o| o.login == me).or_else(|| owners.first()).map(|o| o.login.clone()).unwrap_or_default();
    Ok(Draft { body: file::body(&item), title: item, repo, repos, owner, owners, same })
}

/// `ending_file` — opens the issue the person just read and pressed File on.
#[tauri::command]
async fn ending_file(job: String, index: usize, title: String, repo: String, owner: String) -> Result<Filed, EndingError> {
    let (item, _) = runs().item(&job, index)?;
    file::file(file::args(&title, &repo, &owner, &item)?).await
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![ending_close, ending_diff, ending_undo, ending_draft, ending_file]
}
