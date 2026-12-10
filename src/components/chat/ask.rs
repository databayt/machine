//! One chat turn, from the validated arguments to its last event.

use tauri::ipc::Channel;
use tokio::sync::oneshot;

use crate::{
    model::{self, Brain},
    driver::{DriverKind, Event, Job},
    gabriel::aware::{self, Aware},
    pack::{
        self, DataClass, PackError,
        station::{self, RunClock},
    },
    profile,
    route, sessions,
    settings::{self, FallbackPolicy},
};

use super::class::{
    class_formula, private_allowed, raise_class, run_class_in, started_task_is_private,
};
use super::code::code_note;
use super::extras::tagged_dirs;
use super::fallback::{Cause, climb};
use super::notice::{
    dept_note, fallback_stop, is_arabic, lead_notes, no_route_message, private_refusal,
    private_waits, still_notice,
};
use super::pick::{RunOverride, clean_pick, pick_driver, policy_model, web_seat};
use super::prompt::{
    assemble_prompt, aware_for, memory_for, context_line, handoff_block, hook_installed_here, wants_route_line,
    with_aware, with_context, with_handoff, with_route_line,
};
use super::repo::{block_path_here, validate_repo};
use super::seat_brief::{brief_for, seat_text, thread_of};
use super::run::{RunCtx, RunEnd, ready_routes, run_job, run_rung, should_fall_back};
use super::running::{build_job, register, session_title, valid_job_id};
use super::session::{department_for, resumable};
use super::setup::{RunSetup, SetupInputs};
use super::tool::{ToolKind, tool_config, tool_refusal, tool_refusal_text};
use super::turn::route_event;
use super::types::{ChatError, RunPick, RunTiming};

/// What `ask` does once the webview has called it: validate, gate by data class, run, climb the ladder, close.
#[allow(clippy::too_many_arguments, clippy::too_many_lines)] // the IPC surface: one named argument per field the UI sends; one run, start to end
pub(super) async fn ask_turn(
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
    channel: Channel<Event>,
) -> Result<(), ChatError> {
    // The message cites a CRM record (client data): it can raise the run to private, never lower it.
    let cited_private = private == Some(true);
    let tool = ToolKind::parse(tool.as_deref())?;
    let pick = clean_pick(pick)?;
    let timing = timing.unwrap_or_default();
    let mut clock = RunClock { ask: Some(station::now_ms()), tap: timing.t_tap, send: timing.t_send, ..RunClock::default() };
    let settings = settings::load()?;
    let resolved = profile::current()?;
    // A tool run is a Claude run on the person's own Claude: when the profile or Settings say otherwise it
    // says so and stops, instead of running without the tool.
    if let Some(tool) = tool
        && let Some(why) = tool_refusal(resolved.driver_locked.then_some(resolved.profile.driver), settings.brain)
    {
        let _ = channel.send(Event::Error { message: tool_refusal_text(why, tool, is_arabic(&prompt)) });
        return Ok(());
    }
    let kind = if tool.is_some() { DriverKind::Claude } else { pick_driver(&resolved, driver, settings.driver) };
    // A web seat (`driver: "web"` + `seat`) is a free chat site driven inside the app: it needs its seat.
    let seat = web_seat(kind, seat.as_deref())?;
    let thread = thread_of(thread, seat.is_some())?;
    // A later turn stays one for the data gate below even when its session cannot be resumed on this agent.
    let resumed = session.is_some();
    // A session that once cited private data stays private on every later run, resumable on this agent or not.
    let session_private = match session.clone() {
        Some(id) => tokio::task::spawn_blocking(move || sessions::is_private(&id)).await.unwrap_or(true),
        None => false,
    };
    let session = resumable(session, kind).await;
    let selected = profile::effective_department(&resolved.profile, &settings.department);
    let requested = department.clone().filter(|d| !d.is_empty());
    let department = department_for(&resolved.profile, &settings.department, department.as_deref());
    let root = crate::repos::repos_root().map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))?;
    let repo = validate_repo(repo.as_deref(), &root, &resolved.profile)?;
    let model = policy_model(settings.model_policy, model);
    // The folders the person tagged or attached: only Claude takes them (`--add-dir`), every other agent gets
    // none (Codex's would make the folder writable). Checked here, never trusted from the webview.
    let tagged = match (kind, dirs) {
        (DriverKind::Claude, Some(raw)) if !raw.is_empty() => {
            let (root, profile) = (root.clone(), resolved.profile.clone());
            tokio::task::spawn_blocking(move || dirs::home_dir().map(|h| tagged_dirs(&raw, &h, &root, &profile)).unwrap_or_default()).await.unwrap_or_default()
        }
        _ => Vec::new(),
    };
    // The "what" of the chat: a sub-department and a repo block, kept only when they are plain keywords.
    let sub = sub.as_deref().and_then(sessions::clean_keyword);
    let block = block.as_deref().and_then(sessions::clean_keyword);
    let block_path = match (repo.as_deref(), block.as_deref()) {
        (Some(r), Some(b)) => tokio::task::spawn_blocking({
            let (r, b) = (r.to_owned(), b.to_owned());
            move || block_path_here(&r, &b)
        })
        .await
        .ok()
        .flatten(),
        _ => None,
    };
    let context = context_line(&department, sub.as_deref(), repo.as_deref(), block.as_deref(), block_path.as_deref());
    let seat_context = context_line(&department, sub.as_deref(), repo.as_deref(), block.as_deref(), None);
    let inputs = SetupInputs { resolved, department, kind, task_id, repo, session: session.clone(), root, route, mode, over: RunOverride { model, effort, pick, dirs: tagged }, sub: sub.clone() };
    let configured = settings.brain;
    let arabic = is_arabic(&prompt);
    // The awareness block (sprint, own task, lead, who is online): rendered once, and only when this run could carry
    // it on the Claude route; each job below asks again with the route it is really built for.
    let aware_block = match aware {
        Some(a) if aware::allowed(kind, Brain::Claude, seat.is_some(), !resumed, settings.aware) => {
            let a = aware::with_dept(a, &inputs.department);
            let (dept, me) = (a.dept.clone(), inputs.resolved.profile.login.clone());
            let lead = tokio::task::spawn_blocking(move || aware::lead_from_kun(&dept, &me)).await.ok().flatten();
            aware::render(&aware::with_lead(a, lead))
        }
        _ => None,
    };
    // The memory block (pinned facts, then what the first message recalls from this computer's own memory): same gate as
    // the awareness block, and it ignores the awareness setting because it has none of its own yet.
    let memory_block = if aware::allowed(kind, Brain::Claude, seat.is_some(), !resumed, true) {
        let (first, dept) = (prompt.clone(), inputs.department.clone());
        tokio::task::spawn_blocking(move || crate::memory::inject::block(&first, Some(dept.as_str()).filter(|d| !d.is_empty()))).await.ok().flatten()
    } else {
        None
    };
    // The data gate, before anything is spawned (or a free route's proxy is started). The class comes
    // from kun's files and the started task, never from a flag the webview sends.
    if !valid_job_id(&job_id) {
        return Err(ChatError::BadJobId);
    }
    let task_private = match inputs.task_id.as_deref() {
        Some(id) => started_task_is_private(&inputs.resolved, &inputs.department, id).await,
        None => false,
    };
    let class = raise_class(run_class_in(&inputs.department, class_formula(resumed, timing.formula.as_deref()), task_private).await?, cited_private || session_private);
    let private = class == DataClass::Private;
    let handoff = handoff_block(handoff.as_deref(), session.is_none(), kind, private);
    if private && !private_allowed(kind, configured, seat.is_some()) {
        let _ = channel.send(Event::Error { message: private_refusal(arabic) });
        return Ok(());
    }
    // A seat thread's first ask carries a public-safe brief; private work never has one.
    let brief = brief_for(thread.as_deref().filter(|_| !private), inputs.repo.as_deref(), &inputs.root, &prompt, seat_context.as_deref()).await;
    // The route line for an agent that has no kun hook, from the person's own words, once per ask.
    let route_line = if wants_route_line(kind, seat.is_some(), hook_installed_here()) {
        route::preview(&prompt, &inputs.department, inputs.repo.as_deref()).await.map(|r| r.preface).unwrap_or_default()
    } else {
        String::new()
    };
    // A session that already fell back stays on its free route (when it is still ready), only when fallback is automatic.
    // Private work never rides a sticky fallback: it runs on Claude or not at all.
    let sticky = if !private && tool.is_none() && kind == DriverKind::Claude && !configured.is_free() && settings.fallback == FallbackPolicy::Auto {
        match session.as_deref().and_then(model::fallback_get) {
            Some(b) if ready_routes().await.contains(&b) => Some(b),
            _ => None,
        }
    } else {
        None
    };
    let first = sticky.unwrap_or(configured);
    let mut setup = inputs.setup(first).await?;
    // A tool run loads kun's server for it, from a file in the app's own folder (also in code mode).
    if let Some(tool) = tool {
        let config = tokio::task::spawn_blocking(move || {
            let kun = pack::kun_dir()?;
            let dir = pack::machine_dir()?;
            tool_config(&kun, &dir, tool)
        })
        .await
        .unwrap_or_else(|e| Err(ChatError::Pack(PackError::Profile(e.to_string()))));
        match config {
            Ok(file) => setup.extras.extend(["--mcp-config".to_owned(), file.display().to_string()]),
            Err(e) => {
                let _ = channel.send(Event::Error { message: e.to_string() });
                return Ok(());
            }
        }
    }
    clock.setup = Some(station::now_ms());
    let title = session_title(&prompt, title.as_deref());
    // A called Claude must keep the workspace's deny rules, so the bus knows the workspace before anything runs.
    let workspace = if inputs.resolved.explicit {
        let profile = inputs.resolved.profile.clone();
        let ws = tokio::task::spawn_blocking(move || pack::workspace(&profile)).await.map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))??;
        Some((ws.dir.display().to_string(), ws.settings_file.display().to_string()))
    } else {
        None
    };
    let ctx = RunCtx { title, department: inputs.department.clone(), repo: inputs.repo.clone(), task: inputs.task_id.clone(), sub: sub.clone(), block: block.clone(), bus: crate::door::bus::CallerCtx { private, locked: inputs.resolved.driver_locked.then_some(inputs.resolved.profile.driver), route: configured, root_job: job_id.clone(), workspace } };
    let (tx, mut rx) = oneshot::channel();
    let _registration = register(&job_id, tx)?;
    let mut seen = session.clone();
    let mut notice = sticky.map(|b| still_notice(b, arabic));
    let make_job = |setup: RunSetup| -> Result<Job, ChatError> {
        // A web seat gets the person's words and the one `Context:` line (names only: no local path,
        // no department preface or workspace context leaves the machine).
        let text = if seat.is_some() {
            seat_text(&prompt, seat_context.as_deref(), brief.as_deref())
        } else {
            let block = aware_for(aware_block.as_deref(), kind, setup.brain, seat.is_some(), !resumed, settings.aware);
            with_handoff(with_route_line(with_context(with_aware(with_aware(assemble_prompt(&prompt, &inputs, session.is_some(), &setup.suffix), memory_for(memory_block.as_deref(), kind, setup.brain, seat.is_some(), !resumed)), block), context.as_deref()), &route_line), handoff.as_deref())
        };
        let mut job = build_job(&job_id, kind, text, setup.cwd, session.clone(), setup.extras, setup.env)?;
        job.seat.clone_from(&seat);
        job.thread = thread.clone().map(|id| crate::brainstorm::ThreadAsk { id, said: prompt.clone() });
        job.timeout_secs = setup.timeout;
        job.permission_mode = setup.permission;
        Ok(job)
    };
    // The same words for another rung of the ladder: a fresh run (the session belongs to Claude), on
    // another agent, or on a web seat that gets the person's words only.
    let make_alt_job = |setup: RunSetup, alt: DriverKind, alt_seat: Option<&str>| -> Result<Job, ChatError> {
        let text = if alt_seat.is_some() {
            with_context(prompt.clone(), seat_context.as_deref())
        } else {
            with_route_line(with_context(assemble_prompt(&prompt, &inputs, false, &setup.suffix), context.as_deref()), &route_line)
        };
        let (extras, env) = if alt_seat.is_some() { (Vec::new(), Vec::new()) } else { (setup.extras, setup.env) };
        let mut job = build_job(&job_id, alt, text, setup.cwd, None, extras, env)?;
        job.seat = alt_seat.map(str::to_owned);
        job.timeout_secs = setup.timeout;
        job.permission_mode = setup.permission;
        Ok(job)
    };
    let code_line = setup.code_repo.as_deref().map(code_note);
    let ctx_sent = if seat.is_some() { seat_context.as_deref() } else { context.as_deref() };
    let route_trace = route_event(kind, inputs.route.as_deref(), inputs.mode.as_deref(), &setup, class, ctx_sent);
    let job = make_job(setup)?;
    // The first turn says when the gate moved the request to another department.
    let moved = if session.is_none() { dept_note(&selected, requested.as_deref(), &inputs.department) } else { None };
    for text in lead_notes(moved, code_line, notice.take()) {
        let _ = channel.send(Event::Text { text });
    }
    // One `route` event: what this turn is about to run as, for the trace under the reply.
    let _ = channel.send(route_trace);
    // Attempt 0 on the chosen route (held back while it might turn out to be "Claude unavailable").
    let gated = kind == DriverKind::Claude && !first.is_free();
    // Any other driver (Codex, Opencode, Agy, Hermes, Free) is held the same way: one that ends before
    // answering falls to the next rung when the fallback is automatic. A web seat and Kun's own agent are the person's
    // own pick: a failure ends the turn, it never moves the work to another driver.
    let rung_gated = !private && settings.fallback == FallbackPolicy::Auto && !matches!(kind, DriverKind::Claude | DriverKind::Web | DriverKind::Native) && seat.is_none();
    let mut end = if rung_gated {
        run_rung(&job, true, &mut rx, &ctx, &channel, &mut seen, &mut clock).await
    } else {
        run_job(&job, &mut rx, gated, &ctx, &channel, &mut seen, &mut clock).await
    };
    // Private work waits for Claude: it ends here with one line, and `should_fall_back` says no as well.
    let waiting = match &end {
        RunEnd::Unavailable(why) if private => Some(private_waits(why, arabic)),
        _ => None,
    };
    if let Some(message) = waiting {
        end = RunEnd::Failed(message);
    }
    // Attempt 1, once: Claude was unavailable. Never a loop: the fallback run is not gated or retried.
    end = match end {
        RunEnd::Unavailable(why) if tool.is_none() && should_fall_back(kind, configured, 0, Some(&why), private) => {
            match fallback_stop(settings.fallback, &why, &ready_routes().await, arabic) {
                Some(message) => RunEnd::Failed(message),
                None => climb(&inputs, &make_job, &make_alt_job, &Cause::Unavailable(why), arabic, &mut rx, &ctx, &channel, &mut seen, &mut clock).await,
            }
        }
        RunEnd::Failed(message) if rung_gated => {
            climb(&inputs, &make_job, &make_alt_job, &Cause::Failed { driver: kind, message }, arabic, &mut rx, &ctx, &channel, &mut seen, &mut clock).await
        }
        other => other,
    };
    // One `run` line in station-log.jsonl: where the time went between the tap and the end.
    clock.done = Some(station::now_ms());
    station::log_run(&inputs.department, inputs.repo.as_deref(), timing.formula.as_deref(), matches!(end, RunEnd::Finished(Ok(()))), &clock);
    let last = match end {
        RunEnd::Finished(Ok(())) => None,
        RunEnd::Finished(Err(e)) => Some(Event::Error { message: e.to_string() }),
        RunEnd::Failed(message) => Some(Event::Error { message }),
        RunEnd::Stopped => Some(Event::Done { session: seen, ok: false, result: Some("stopped".into()) }),
        RunEnd::Unavailable(why) => Some(Event::Error { message: no_route_message(&why, None, arabic) }),
    };
    if let Some(event) = last {
        let _ = channel.send(event);
    }
    Ok(())
}
