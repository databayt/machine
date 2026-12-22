use tauri::{
    AppHandle, Runtime,
    ipc::{Channel, Invoke},
};

use crate::{
    driver::{DriverKind, Event},
    gabriel::aware::Aware,
    pack::PackError,
    profile, sessions, settings,
};

use super::code::code_clone;
use super::do_marker::{DoMarkers, parse_here};
use super::pick::{pick_driver, run_state_of};
use super::repo::{blocks_here, validate_repo};
use super::running::cancel;
use super::types::{BlockEntry, ChatError, RefineFocus, RunPick, RunState, RunTiming};
use super::{ask, carry, clean, preview, ready, refine, rehearse, repo_menu, signin, suggest, transcript};

/// `ask` — runs one prompt, streaming events to `channel`. The frontend supplies `job_id`
/// so it can call `stop` before this command returns. With `task_id` the run is a task's: its
/// repos join as `--add-dir` and the prompt points at `TASK.md`. With `repo` the run is limited to
/// that repository (`--add-dir` only it) and a new session opens with a line naming it and the
/// department. `route` is one of the department's route ids (`pack.json` `routes`): it sets the
/// permission mode, model, effort and agent, and its suffix is appended to the prompt; an unknown id
/// rejects the call. `mode` (`"plan"` | `"auto"`, anything else is auto) is the older way, used when
/// `route` is absent: it picks the route called `plan` or `do`. Run-time failures arrive as an
/// `error` event; only bad arguments reject the call. `department` is the main gate's pick for this
/// message (a department the profile authorizes; anything else is ignored): it replaces the one chosen in
/// Settings for this run only, and the data-class guard below reads the department it names. `thread` (1 to 80 of
/// `[A-Za-z0-9_-]`, else the call rejects) is the home chat's id: only a web seat uses it, as one saved conversation
/// per thread, and its first ask carries a public-safe brief. Any other target ignores it.
/// `permission` is the mode the chat was cycled to (`manual` | `acceptedits` | `plan` | `auto` | `bypass`); without one it is
/// Settings'. A route that plans still plans, and a profile with read-only code never gets `bypass`. `pay` is the
/// chat's route: `free` (the first ready free route; a private chat refuses it) or `paid` (Claude); without one, Settings'.
#[tauri::command]
#[allow(clippy::too_many_arguments, clippy::too_many_lines)] // the IPC surface: one named argument per field the UI sends; one run, start to end
async fn ask<R: Runtime>(
    app: AppHandle<R>,
    prompt: String,
    session: Option<String>,
    driver: Option<DriverKind>,
    seat: Option<String>,
    job_id: String,
    task_id: Option<String>,
    repo: Option<String>,
    mode: Option<String>,
    route: Option<String>,
    model: Option<String>,
    effort: Option<String>,
    timing: Option<RunTiming>,
    title: Option<String>,
    department: Option<String>,
    sub: Option<String>,
    block: Option<String>,
    pick: Option<RunPick>,
    handoff: Option<String>,
    tool: Option<String>,
    dirs: Option<Vec<String>>,
    private: Option<bool>,
    aware: Option<Aware>,
    thread: Option<String>,
    permission: Option<String>,
    pay: Option<String>,
    plain: Option<bool>,
    channel: Channel<Event>,
) -> Result<(), ChatError> {
    let arabic = crate::permit::is_arabic(&prompt);
    let done = ask::ask_turn(
        prompt,
        session,
        driver,
        seat,
        job_id,
        task_id,
        repo,
        mode,
        route,
        model,
        effort,
        timing,
        title,
        department,
        sub,
        block,
        pick,
        handoff,
        tool,
        dirs,
        private,
        aware,
        thread,
        permission,
        pay,
        plain,
        channel,
    )
    .await;
    crate::permit::tell(&app, crate::permit::Why::Answered, arabic);
    done
}

/// `run_state` — the agent, route and pin a run would use, so the picker can say when a pick will not apply.
#[tauri::command(async)]
fn run_state() -> Result<RunState, ChatError> {
    Ok(run_state_of(&settings::load()?, &profile::current()?))
}

/// `refine` — rewrites rough text as a professional brief for the department (and, when the pack has
/// routes, ends with a `route: <id>` line). One fresh plan-mode Claude turn on sonnet at medium effort,
/// 240 seconds at most, no session kept. `quick` is the rewrite inside a send: a bare call, 8 seconds at most.
#[tauri::command]
async fn refine(
    prompt: String,
    repo: Option<String>,
    department: Option<String>,
    focus: Option<RefineFocus>,
    quick: Option<bool>,
) -> Result<String, ChatError> {
    if quick == Some(true) {
        return refine::quick(prompt, department, focus).await;
    }
    refine::rewrite(prompt, repo, department, focus).await
}

/// `voice_clean_ready` — a dictation began: starts the process that will fix it, so the fix does not wait for a cold start.
#[tauri::command]
async fn voice_clean_ready(department: Option<String>) {
    clean::ready(department).await;
}

/// `voice_clean` — fixes speech-recognition errors in a dictation with one small question to the person's own Claude
/// (`voice/cleanup.rs`, 10 seconds at most). It never errors: `null` means "use the raw text" — a private
/// department, a free route, empty or over-long text, a timeout, a failure or an answer that is a
/// rewrite rather than a correction. A change that does not sound like what was heard is left out.
#[tauri::command]
async fn voice_clean(text: String, department: Option<String>) -> Option<String> {
    clean::clean(text, department).await
}

/// `repo_menu` — the repositories this machine's profile may use, hogwarts first; the same in every department.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value, unused_variables)]
fn repo_menu(department: String) -> Vec<repo_menu::RepoEntry> {
    profile::current().map(|r| repo_menu::allowed_menu(&r.profile)).unwrap_or_default()
}

/// `blocks` — the blocks of `repo` listed in kun's index, sorted by name. Empty when the index or the
/// repo is missing; never an error. Read only.
#[tauri::command]
async fn blocks(repo: String) -> Vec<BlockEntry> {
    tokio::task::spawn_blocking(move || blocks_here(&repo)).await.unwrap_or_default()
}

/// `cli_sessions` — the Claude CLI's own conversations in `repo`'s clone, newest first (at most 30), so a
/// session begun in a terminal can be picked up here. Empty unless a run for this repo would be in code
/// mode (same driver, profile and clone test as `ask`). Read only.
#[tauri::command]
async fn cli_sessions(repo: String) -> Result<Vec<sessions::CliSession>, ChatError> {
    tokio::task::spawn_blocking(move || {
        let settings = settings::load()?;
        let resolved = profile::current()?;
        let kind = pick_driver(&resolved, None, settings.driver);
        let root = crate::repos::repos_root().map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))?;
        let Some(repo) = validate_repo(Some(&repo), &root, &resolved.profile)? else {
            return Ok(Vec::new());
        };
        Ok(code_clone(&resolved, kind, Some(&repo), false, &root)
            .map(|dir| sessions::cli_sessions(&dir))
            .unwrap_or_default())
    })
    .await
    .map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))?
}

/// `stop` — cancels a running job. True when it was running.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn stop(job_id: String) -> bool {
    cancel(&job_id)
}

/// `ready` — which agents and seats are ready to answer, one row each (see [`ready::Ready`]). `fresh` makes the
/// local checks run again instead of reusing an answer under ten minutes old. Reads state and runs the cheap,
/// read-only checks; no model is called and no seat window is opened.
#[tauri::command]
async fn ready(fresh: Option<bool>) -> Vec<ready::Ready> {
    tokio::task::spawn_blocking(move || ready::rows_now(fresh.unwrap_or(false))).await.unwrap_or_default()
}

/// `do_markers` — takes the `[[do:…]]` action markers out of a finished reply and returns the ones on the allowlist
/// (a step the readiness catalog has, a settings page of the app) with the text the person reads. Nothing runs.
#[tauri::command]
async fn do_markers(text: String) -> DoMarkers {
    let shown = text.clone();
    tokio::task::spawn_blocking(move || parse_here(&text)).await.unwrap_or(DoMarkers { prose: shown, actions: Vec::new() })
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![ask, refine, voice_clean_ready, voice_clean, stop, repo_menu, blocks, cli_sessions, run_state, ready, suggest::suggest, signin::claude_signin, signin::claude_signin_code, signin::claude_signin_cancel, do_markers, carry::chat_carry, transcript::chat_transcript, preview::attach_preview, rehearse::rehearsal, rehearse::rehearsed]
}
