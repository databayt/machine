use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};

use serde_json::{Value, json};
use tauri::{Runtime, ipc::Invoke};

use super::{
    drive, queue,
    runner::{self, QUICK},
    types::{LoopError, Now, Want},
    validation::{decide_args, mend_input, run_id, want_args},
};
use crate::door::bus;

/// `orderchain_lines` — the selects, the drawn loop and what the chosen output still needs.
#[tauri::command]
async fn orderchain_lines(want: Want) -> Result<Value, LoopError> {
    runner::run(want_args("lines", &want)?, QUICK).await
}

/// `orderchain_runs` — the runs of one output, newest first.
#[tauri::command]
async fn orderchain_runs(line: String) -> Result<Value, LoopError> {
    runner::run(want_args("runs", &Want { line, ..Want::default() })?, QUICK).await
}

/// `orderchain_show` — one run with its draft, its faults and its tries.
#[tauri::command]
async fn orderchain_show(run: String) -> Result<Value, LoopError> {
    runner::run(vec!["show".to_owned(), run_id(&run)?.to_owned()], QUICK).await
}

/// `orderchain_start` — begins a run and works on it; `{missing}` when something has to be made first.
#[tauri::command]
async fn orderchain_start(want: Want) -> Result<Value, LoopError> {
    if drive::now().doing.is_some() {
        return Err(LoopError::Busy);
    }
    let run = runner::run(want_args("start", &want)?, QUICK).await?;
    if let Some(id) = run["id"].as_str() {
        drive::go(run_id(id)?)?;
    }
    Ok(run)
}

/// `orderchain_go` — goes on with a run that was stopped.
#[tauri::command]
async fn orderchain_go(run: String) -> Result<(), LoopError> {
    drive::go(run_id(&run)?)
}

/// `orderchain_stop` — stops the work now; the run keeps its place.
#[tauri::command]
async fn orderchain_stop() {
    drive::stop();
}

/// `orderchain_now` — what is being worked on. Memory and one small folder, so the screen may ask often.
#[tauri::command]
async fn orderchain_now() -> Now {
    Now { waiting: queue::waiting(), ..drive::now() }
}

/// `orderchain_decide` — the person's yes, or back with reasons; the work goes on by itself when more is to be done.
#[tauri::command]
async fn orderchain_decide(run: String, yes: bool, reasons: Vec<String>, pages: Vec<u32>) -> Result<Value, LoopError> {
    answer(decide_args(&run, yes, &reasons, &pages)?, "").await
}

/// `orderchain_again` — two more tries for a run that stopped after two.
#[tauri::command]
async fn orderchain_again(run: String) -> Result<Value, LoopError> {
    answer(vec!["decide".to_owned(), run_id(&run)?.to_owned(), "--again".to_owned()], "").await
}

/// `orderchain_mend` — the person's own words in the draft, part by part; the judges read them next, as they would a model's.
#[tauri::command]
async fn orderchain_mend(run: String, fields: BTreeMap<String, String>) -> Result<Value, LoopError> {
    answer(vec!["mend".to_owned(), run_id(&run)?.to_owned()], &mend_input(&fields)?).await
}

async fn answer(args: Vec<String>, input: &str) -> Result<Value, LoopError> {
    // Checked first: an answer must not be saved and then find nobody to go on with it.
    if drive::now().doing.is_some() {
        return Err(LoopError::Busy);
    }
    let run = runner::run_with(args, input, QUICK).await?;
    if let (Some("open"), Some(id)) = (run["state"].as_str(), run["id"].as_str()) {
        drive::go(run_id(id)?)?;
    }
    Ok(run)
}

/// `orderchain_tools` — the clone's tools as it lists them, and the state of the two accounts this app works through.
#[tauri::command]
async fn orderchain_tools() -> Result<Value, LoopError> {
    let mut tools = runner::run(vec!["tools".to_owned()], QUICK).await?;
    let ready = tokio::task::spawn_blocking(crate::chat::ready::rows_with_runner).await.unwrap_or_default();
    let mine: Vec<_> = ready.into_iter().filter(|r| r.target == "agent:claude" || r.target.strip_prefix("image:").is_some_and(|s| bus::IMAGE_SEATS.contains(&s))).collect();
    tools["accounts"] = json!(mine);
    Ok(tools)
}

/// `orderchain_picture` — a picture of a run as a `data:` URL; only from the runs' own folder.
#[tauri::command]
async fn orderchain_picture(path: String) -> Option<String> {
    tokio::task::spawn_blocking(move || bus::picture_data_url(&runner::root()?, &path)).await.ok().flatten()
}

/// `orderchain_open` — a film, a magazine or a picture in this computer's own viewer; only from the runs' own folder.
#[tauri::command]
async fn orderchain_open(path: String) -> Result<(), LoopError> {
    let file = runner::root().and_then(|r| openable(&r, Path::new(&path))).ok_or(LoopError::Bad)?;
    let (program, first) = if cfg!(target_os = "macos") {
        ("/usr/bin/open", None)
    } else if cfg!(windows) {
        ("rundll32", Some("url.dll,FileProtocolHandler"))
    } else {
        ("xdg-open", None)
    };
    let mut cmd = crate::quiet::hidden(tokio::process::Command::new(program));
    cmd.args(first).arg(crate::pack::health::plain_path(&file.display().to_string()));
    let ok = cmd.status().await.is_ok_and(|s| s.success());
    if ok { Ok(()) } else { Err(LoopError::Said("the file did not open".to_owned())) }
}

/// `file` when it is a finished piece inside `root`, links and `..` resolved.
fn openable(root: &Path, file: &Path) -> Option<PathBuf> {
    let real = file.canonicalize().ok()?;
    let kind = real.extension()?.to_str()?.to_ascii_lowercase();
    (real.starts_with(root.canonicalize().ok()?) && real.is_file() && ["png", "jpg", "pdf", "mp4"].contains(&kind.as_str())).then_some(real)
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        orderchain_lines,
        orderchain_runs,
        orderchain_show,
        orderchain_start,
        orderchain_go,
        orderchain_stop,
        orderchain_now,
        orderchain_decide,
        orderchain_again,
        orderchain_mend,
        orderchain_tools,
        orderchain_picture,
        orderchain_open
    ]
}

#[cfg(test)]
mod tests {
    use super::openable;

    #[test]
    fn only_a_finished_piece_of_a_run_is_opened() {
        let (root, other) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let put = |d: &std::path::Path, n: &str| {
            std::fs::write(d.join(n), "x").unwrap();
            d.join(n)
        };
        assert!(openable(root.path(), &put(root.path(), "film.mp4")).is_some());
        assert!(openable(root.path(), &put(root.path(), "run.command")).is_none());
        assert!(openable(root.path(), &put(other.path(), "film.mp4")).is_none());
        assert!(openable(root.path(), &root.path().join("none.pdf")).is_none());
    }
}
