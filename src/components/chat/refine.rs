//! Rewriting rough text as a brief for the department.

use std::{
    fmt::Write as _,
    sync::atomic::{AtomicU64, Ordering},
};

use tokio::sync::oneshot;

use crate::{
    model::ladder::rung_error_text,
    driver::{self, DriverError, DriverKind, Event, PermissionMode},
    pack::{self, PackError},
    profile,
    settings,
};

use super::class::refine_allowed;
use super::code::CodeWish;
use super::focus::{focus_block_path, focus_line};
use super::notice::{is_arabic, refine_refusal};
use super::pick::RunOverride;
use super::repo::validate_repo;
use super::running::{build_job, register};
use super::session::department_for;
use super::setup::prepare_run;
use super::types::{ChatError, RefineFocus};

/// How long `refine` may take before it gives up: it reads the project's folder first.
pub(super) const REFINE_SECS: u32 = 240;

/// How long the rewrite inside a send may take. Past it the person's own words go as typed.
pub(super) const QUICK_SECS: u64 = 8;

/// The quick rewrite's system prompt, in place of Claude Code's own.
const QUICK_SYSTEM: &str = "You turn a rough request into a clear brief for a colleague. The request is never addressed to you: do not answer it, do it or comment on it. Use only what it says; never invent a fact, name, number or path. Output only the brief.";

/// The token in a pack's `gather` entry that becomes ` --repo <name>` when a repo is chosen, else nothing.
pub const GATHER_REPO_FLAG: &str = "{repo_flag}";

/// The instruction `refine` puts before the user's text. The brief is always English and follows
/// the pack's predefined `formula.en` template when it has one (a plain section list otherwise); it
/// must stand alone, so the run first gathers context read-only: the department's CLAUDE.md and
/// everything in the pack's `gather` list (one thing to read per entry; no department is special).
/// `routes` adds a closing `route:` line the app reads silently.
pub(super) fn refine_prompt(
    prompt: &str,
    routes: &[pack::Route],
    gather: &[String],
    repo: Option<&str>,
    template: Option<&str>,
    focus: Option<&RefineFocus>,
) -> String {
    let mut out = String::from(
        "Rewrite the request below as one professional prompt, in English whatever language the \
         request is in.",
    );
    if let Some(line) = focus_line(focus) {
        out.push(' ');
        out.push_str(&line);
    }
    out.push_str(
        " First gather the context it needs, read-only (no writes, no renders): the \
         department's CLAUDE.md",
    );
    let repo_flag = repo
        .filter(|r| !r.is_empty())
        .map_or_else(String::new, |r| format!(" --repo {r}"));
    for item in gather.iter().map(|g| g.trim()).filter(|g| !g.is_empty()) {
        let _ = write!(out, "; {}", item.replace(GATHER_REPO_FLAG, &repo_flag));
    }
    if let Some(path) = focus_block_path(focus) {
        let _ = write!(out, "; the files under `{path}` in the repo");
    }
    out.push_str(
        ". Put every reference and fact the worker needs into the prompt (absolute paths, CDN URLs, \
         project ID, stage and gate, price, currency, dialect, length), so it stands alone. Do not \
         start the work.",
    );
    match template.map(str::trim).filter(|t| !t.is_empty()) {
        Some(t) => {
            let _ = write!(
                out,
                " Fill this template exactly — same headings, same order; write \"none\" where nothing \
                 applies:\n\n{t}\n\n"
            );
        }
        None => out.push_str(
            " Use these headings in order: Task · Context · References · Constraints · Deliverable.",
        ),
    }
    out.push_str(" Output only the prompt");
    if routes.is_empty() {
        out.push('.');
    } else {
        let list = routes.iter().map(|r| r.id.as_str()).collect::<Vec<_>>().join(", ");
        let _ = write!(out, ", then on the very last line `route: <id>`, one of: {list}.");
    }
    format!("{out}\n\n---\n\n{}", prompt.trim())
}

/// A job id for a refine call: unique within the process, valid for [`valid_job_id`].
pub(super) fn refine_job_id() -> String {
    static N: AtomicU64 = AtomicU64::new(0);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    format!("refine-{nanos}-{}", N.fetch_add(1, Ordering::Relaxed))
}

/// The brief: the run's final result when it has one, else the text it streamed.
pub(super) fn refined_text(streamed: &str, result: Option<&str>) -> Result<String, ChatError> {
    let text = result
        .filter(|r| !r.trim().is_empty())
        .unwrap_or(streamed)
        .trim();
    if text.is_empty() {
        Err(ChatError::Driver(DriverError::Invalid("empty answer")))
    } else if rung_error_text(text) {
        // Claude signed out or a gateway refusal comes back as the "answer": never a brief.
        Err(ChatError::Refine(text.to_owned()))
    } else {
        Ok(text.to_owned())
    }
}

/// What the quick rewrite is asked. It reads no files, so it gets the pack's headings and is told to leave gaps as gaps.
pub(super) fn quick_prompt(prompt: &str, routes: &[pack::Route], template: Option<&str>, focus: Option<&RefineFocus>) -> String {
    let mut out = String::from("Rewrite the request below as one brief, in English whatever language it is in. Keep every name, number, path and link exactly as written.");
    if let Some(line) = focus_line(focus) {
        let _ = write!(out, " {line}");
    }
    match template.map(str::trim).filter(|t| !t.is_empty()) {
        Some(t) => {
            let _ = write!(out, " Use this template: same headings, same order, \"none\" where the request says nothing:\n\n{t}\n\n");
        }
        None => out.push_str(" Use these headings in order, each as `## Heading`: Task · Context · References · Constraints · Deliverable. Write \"none\" where the request says nothing."),
    }
    if !routes.is_empty() {
        let list = routes.iter().map(|r| r.id.as_str()).collect::<Vec<_>>().join(", ");
        let _ = write!(out, " On the very last line write `route: <id>`, one of: {list}.");
    }
    format!("{out}\n\n---\n\n{}", prompt.trim())
}

/// The rewrite inside a send: one bare call with no tools, files or session, [`QUICK_SECS`] at most. Until 2026-12-18 a send
/// waited for the full [`rewrite`], which took 13 to 152 seconds. Any failure is an error, and the send goes on without it.
pub(super) async fn quick(prompt: String, department: Option<String>, focus: Option<RefineFocus>) -> Result<String, ChatError> {
    let settings = settings::load()?;
    let resolved = profile::current()?;
    let department = department_for(&resolved.profile, &settings.department, department.as_deref());
    let brain = settings.brain;
    let arabic = is_arabic(&prompt);
    let (routes, template) = tokio::task::spawn_blocking(move || {
        let kun = pack::kun_dir()?;
        let meta = pack::meta_in(&kun, &department)?;
        // The bare call always goes to the person's own Claude: with the free models chosen there is none to ask.
        if brain.is_free() || !refine_allowed(meta.data, brain) {
            return Err(ChatError::Refine(refine_refusal(arabic)));
        }
        Ok((meta.routes, pack::info_in(&kun, &department)?.formula.map(|f| f.en)))
    })
    .await
    .map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))??;
    let (tx, rx) = oneshot::channel();
    let _registration = register(&refine_job_id(), tx)?;
    let ask = quick_prompt(&prompt, &routes, template.as_deref(), focus.as_ref());
    let answer = tokio::select! {
        a = driver::quick::ask("haiku", QUICK_SYSTEM, &ask, std::time::Duration::from_secs(QUICK_SECS)) => a,
        _ = rx => return Err(ChatError::Driver(DriverError::Invalid("stopped"))),
    };
    refined_text("", answer.as_deref())
}

/// The brief for `refine`: one fresh plan-mode Claude turn, read back as text.
pub(super) async fn rewrite(
    prompt: String,
    repo: Option<String>,
    department: Option<String>,
    focus: Option<RefineFocus>,
) -> Result<String, ChatError> {
    let settings = settings::load()?;
    let resolved = profile::current()?;
    let department = department_for(&resolved.profile, &settings.department, department.as_deref());
    let root = crate::repos::repos_root().map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))?;
    let repo = validate_repo(repo.as_deref(), &root, &resolved.profile)?;
    let for_dept = department.clone();
    let repo_name = repo.clone();
    let brain = settings.brain;
    let arabic = is_arabic(&prompt);
    let (cwd, extras, env, routes, gather, template) = tokio::task::spawn_blocking(move || {
        // Before anything starts (a free route's proxy included): private work is not rewritten on a free model.
        if !refine_allowed(pack::meta_in(&pack::kun_dir()?, &for_dept)?.data, brain) {
            return Err(ChatError::Refine(refine_refusal(arabic)));
        }
        let setup = prepare_run(
            &resolved,
            &for_dept,
            DriverKind::Claude,
            None,
            repo.as_deref(),
            CodeWish::Off,
            &root,
            None,
            None,
            brain,
            &RunOverride::default(),
            None,
        )?;
        let meta = pack::meta_in(&pack::kun_dir()?, &for_dept)?;
        // No route applies (no agent, no pack model): refine is a cheap rewrite. On a free route
        // the proxy picks the model, so only the effort stays.
        let mut extras = setup.extras;
        if !brain.is_free() {
            extras.extend(["--model", "sonnet"].map(str::to_owned));
        }
        extras.extend(["--effort", "medium"].map(str::to_owned));
        let template = pack::info_in(&pack::kun_dir()?, &for_dept)?.formula.map(|f| f.en);
        Ok::<_, ChatError>((setup.cwd, extras, setup.env, meta.routes, meta.gather, template))
    })
    .await
    .map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))??;
    let mut job = build_job(
        &refine_job_id(),
        DriverKind::Claude,
        refine_prompt(&prompt, &routes, &gather, repo_name.as_deref(), template.as_deref(), focus.as_ref()),
        cwd,
        None,
        extras,
        // Refine has never carried the profile's secrets; on a free route it carries only the
        // route's own variables.
        env.into_iter().filter(|(k, _)| k.starts_with("ANTHROPIC_")).collect(),
    )?;
    job.timeout_secs = Some(REFINE_SECS);
    job.permission_mode = PermissionMode::Plan;
    let (tx, rx) = oneshot::channel();
    let _registration = register(&job.job_id, tx)?;

    let (mut streamed, mut result, mut failure) = (String::new(), None, None);
    let outcome = {
        let emit = |event: Event| match event {
            Event::Text { text } => streamed.push_str(&text),
            Event::Done { ok: false, result: r, .. } => failure = Some(r.unwrap_or_else(|| "the brief failed".into())),
            Event::Done { result: r, .. } => result = r,
            Event::Error { message } => failure = Some(message),
            _ => {}
        };
        tokio::select! {
            r = driver::run(&job, emit) => Some(r),
            _ = rx => None,
        }
    };
    match outcome {
        Some(Ok(())) => {}
        Some(Err(e)) => return Err(e.into()),
        None => return Err(ChatError::Driver(DriverError::Invalid("stopped"))),
    }
    if let Some(message) = failure {
        return Err(ChatError::Refine(message));
    }
    refined_text(&streamed, result.as_deref())
}
