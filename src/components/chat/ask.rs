//! One chat turn, from the validated arguments to its last event.

use tauri::ipc::Channel;
use tokio::sync::oneshot;

use crate::{
    driver::{BlockedWhy, DriverKind, Event, Job, PermissionMode},
    gabriel::aware::Aware,
    pack::{
        DataClass, PackError,
        station::{self, RunClock},
    },
    profile,
    sessions,
    settings::{self, FallbackPolicy},
};

use super::class::{
    class_formula, held_class, keyless, moves_to_claude, private_allowed, started_task_is_private,
};
use super::blocked::{self, last_event, why_of};
use super::extras::tagged_dirs;
use super::fallback::{Cause, climb};
use super::machine_aware;
use super::notice::{dept_note, fallback_stop, is_arabic, lead_notes, private_moved, private_waits, repo_absent, still_notice};
use super::pick::{RunOverride, clean_pick, pick_driver, policy_model, route_for, web_seat};
use super::prompt::{
    Around, add_system, compose, context_line, handoff_block, memory_for, route_line_for, with_context, with_guest,
};
use super::repo::{block_path_here, repo_or_absent};
use super::opening::opening_blocks;
use super::seat_brief::{brief_for, seat_text, thread_of};
use super::cutoff::{carry_on, may_continue, sticky_route};
use super::run::{RunCtx, RunEnd, deliver_all, ready_routes, run_job, run_rung, should_fall_back};
use super::running::{build_job, register, session_title, valid_job_id};
use super::session::{department_for, resumable};
use super::setup::{RunSetup, SetupInputs};
use super::tool::{ToolKind, tool_flags, tool_refusal, tool_refusal_text};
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
    permission: Option<String>,
    pay: Option<String>,
    plain: Option<bool>,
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
    // A later turn stays one for the data gate below even when its session cannot be resumed on this agent.
    let resumed = session.is_some();
    // A session that once cited private data stays private on every later run, resumable on this agent or not.
    let session_private = match session.clone() {
        Some(id) => tokio::task::spawn_blocking(move || sessions::is_private(&id)).await.unwrap_or(true),
        None => false,
    };
    let selected = profile::effective_department(&resolved.profile, &settings.department);
    let requested = department.clone().filter(|d| !d.is_empty());
    let department = department_for(&resolved.profile, &settings.department, department.as_deref());
    // The data gate, before anything is spawned (or a free route's proxy is started). The class comes
    // from kun's files and the started task, never from a flag the webview sends.
    if !valid_job_id(&job_id) {
        return Err(ChatError::BadJobId);
    }
    let task_private = match task_id.as_deref() {
        Some(id) => started_task_is_private(&resolved, &department, id).await,
        None => false,
    };
    let (class, client) = held_class(&department, class_formula(resumed, timing.formula.as_deref()), task_private, cited_private || session_private).await?;
    let private = class == DataClass::Private;
    // Another agent picked for private work gives way to the person's own Claude, with one line on the first turn.
    let asked = kind;
    let to_claude = moves_to_claude(asked, private, resolved.driver_locked);
    let (kind, seat, thread) = if to_claude { (DriverKind::Claude, None, None) } else { (kind, seat, thread) };
    // A web seat (`driver: "web"` + `seat`) is a free chat site driven inside the app: it needs its seat.
    let seat = web_seat(kind, seat.as_deref())?;
    let thread = thread_of(thread, seat.is_some())?;
    let session = resumable(session, kind).await;
    let root = crate::repos::repos_root().map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))?;
    let (repo, absent) = repo_or_absent(repo.as_deref(), &root, &resolved.profile)?;
    // Who works is settled on the first turn (a matched formula: the department's lead; else Claude Code as it is) and kept.
    let plain = session.as_deref().map_or(plain == Some(true), sessions::is_plain);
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
    let context = with_guest(context_line(&department, sub.as_deref(), repo.as_deref(), block.as_deref(), block_path.as_deref()), &department, sub.as_deref());
    let seat_context = context_line(&department, sub.as_deref(), repo.as_deref(), block.as_deref(), None);
    let inputs = SetupInputs { resolved, department, kind, task_id, repo, session: session.clone(), root, route, mode, over: RunOverride { model, effort, pick, dirs: tagged, plain }, sub: sub.clone(), permission: permission.as_deref().and_then(PermissionMode::chosen).unwrap_or(settings.permission) };
    let configured = match route_for(pay.as_deref(), settings.brain, session.as_deref(), is_arabic(&prompt)).await {
        Ok(b) => b,
        Err(message) => {
            let _ = channel.send(blocked::event(BlockedWhy::NoFree, false, message));
            return Ok(());
        }
    };
    let arabic = is_arabic(&prompt);
    // The awareness and memory blocks: rendered once, only when this run could carry them on the Claude route.
    let (aware_block, memory_block) = opening_blocks(aware, kind, seat.is_some(), !resumed, settings.aware, &inputs.department, &inputs.resolved.profile.login, &prompt).await;
    // The machine block: a newcomer's chat, or one that asks about setup, knows what this computer lacks.
    let machine_block = machine_aware::block_for(&prompt, seat.is_some(), !resumed, &inputs.department, sub.as_deref()).await;
    let handoff = handoff_block(handoff.as_deref(), session.is_none(), kind, private);
    if private && !private_allowed(kind, configured, seat.is_some()) {
        let _ = channel.send(blocked::private_event(arabic));
        return Ok(());
    }
    // A seat thread's first ask carries a public-safe brief; private work never has one.
    let brief = brief_for(thread.as_deref().filter(|_| !private), inputs.repo.as_deref(), &inputs.root, &prompt, seat_context.as_deref()).await;
    // The route line for an agent that has no kun hook, from the person's own words, once per ask.
    let route_line = route_line_for(kind, seat.is_some(), &prompt, &inputs.department, inputs.repo.as_deref()).await;
    // A session that already fell back stays on its free route while it holds; never when the chat chose its route.
    let sticky = if pay.is_none() && tool.is_none() { sticky_route(kind, configured, settings.fallback, private, session.as_deref()).await } else { None };
    let first = sticky.unwrap_or(configured);
    let mut setup = match inputs.setup(first).await {
        Err(ChatError::Brain(e)) if first.is_free() => {
            let _ = channel.send(blocked::event(BlockedWhy::NoFree, private, e.to_string()));
            return Ok(());
        }
        other => other?,
    };
    // The other live sessions in this repo, so parallel sessions on one checkout do not collide (peers).
    setup.extras.extend(crate::peers::awareness_flags(kind, inputs.repo.clone(), session.clone()).await);
    // A tool run loads kun's server for it, from a file in the app's own folder (also in code mode).
    if let Some(tool) = tool {
        match tool_flags(tool).await {
            Ok(flags) => setup.extras.extend(flags),
            Err(e) => {
                let _ = channel.send(Event::Error { message: e.to_string() });
                return Ok(());
            }
        }
    }
    clock.setup = Some(station::now_ms());
    let title = session_title(&prompt, title.as_deref());
    // A called Claude must keep the workspace's deny rules, so the bus knows the workspace before anything runs.
    let workspace = super::setup::workspace_of(&inputs.resolved).await?;
    let ctx = RunCtx { title, department: inputs.department.clone(), repo: inputs.repo.clone(), task: inputs.task_id.clone(), sub: sub.clone(), block: block.clone(), plain, cites: client, cited: cited_private, bus: crate::door::bus::CallerCtx { private, locked: inputs.resolved.driver_locked.then_some(inputs.resolved.profile.driver), route: configured, root_job: job_id.clone(), workspace } };
    let (tx, mut rx) = oneshot::channel();
    let _registration = register(&job_id, tx)?;
    let mut seen = session.clone();
    if let Some(id) = &session {
        crate::permit::belongs(&job_id, id);
    }
    let mut notice = sticky.map(|b| still_notice(b, arabic)).or_else(|| (to_claude && !resumed).then(|| private_moved(asked, arabic)));
    let make_job = |setup: RunSetup| -> Result<Job, ChatError> {
        // A web seat gets the person's words and the one `Context:` line (names only: no local path,
        // no department preface or workspace context leaves the machine).
        let (text, system) = if seat.is_some() {
            (seat_text(&prompt, seat_context.as_deref(), brief.as_deref()), None)
        } else {
            let around = Around {
                memory: memory_for(memory_block.as_deref(), kind, setup.brain, false, !resumed),
                aware: aware_block.pick(kind, setup.brain, !resumed),
                machine: machine_block.as_deref(),
                context: context.as_deref(),
                route_line: &route_line,
                handoff: handoff.as_deref(),
            };
            compose(&prompt, &inputs, kind, session.is_some(), &setup.suffix, &around)
        };
        let mut extras = setup.extras;
        add_system(&mut extras, system);
        let mut job = build_job(&job_id, kind, text, setup.cwd, session.clone(), extras, setup.env)?;
        job.seat.clone_from(&seat);
        job.thread = thread.clone().map(|id| crate::brainstorm::ThreadAsk { id, said: prompt.clone() });
        job.timeout_secs = setup.timeout;
        job.permission_mode = setup.permission;
        Ok(keyless(job, client, setup.brain))
    };
    // The same words for another rung of the ladder: a fresh run (the session belongs to Claude), on
    // another agent, or on a web seat that gets the person's words only.
    let make_alt_job = |setup: RunSetup, alt: DriverKind, alt_seat: Option<&str>| -> Result<Job, ChatError> {
        let text = if alt_seat.is_some() {
            with_context(prompt.clone(), seat_context.as_deref())
        } else {
            let around = Around { aware: aware_block.pick(alt, setup.brain, true), machine: machine_block.as_deref(), context: context.as_deref(), route_line: &route_line, ..Around::default() };
            compose(&prompt, &inputs, alt, false, &setup.suffix, &around).0
        };
        let (extras, env) = if alt_seat.is_some() { (Vec::new(), Vec::new()) } else { (setup.extras, setup.env) };
        let mut job = build_job(&job_id, alt, text, setup.cwd, None, extras, env)?;
        job.seat = alt_seat.map(str::to_owned);
        job.timeout_secs = setup.timeout;
        job.permission_mode = setup.permission;
        Ok(keyless(job, client, setup.brain))
    };
    let ctx_sent = if seat.is_some() { seat_context.as_deref() } else { context.as_deref() };
    let route_trace = route_event(kind, inputs.route.as_deref(), inputs.mode.as_deref(), &setup, class, ctx_sent);
    let job = make_job(setup)?;
    // The first turn says when the gate moved the request to another department.
    let moved = if session.is_none() { dept_note(&selected, requested.as_deref(), &inputs.department, arabic) } else { None };
    for text in lead_notes(moved, absent.filter(|_| !resumed).map(|r| repo_absent(&r, arabic)), notice.take()) {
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
    if let RunEnd::Unavailable(why) = &end
        && private
        && why_of(why).is_none()
    {
        end = RunEnd::Failed(private_waits(why, arabic));
    }
    // Attempt 1, once: Claude was unavailable. Never a loop: the fallback run is not gated or retried.
    end = match end {
        RunEnd::Unavailable(why) if tool.is_none() && why_of(&why).is_none() && should_fall_back(kind, configured, 0, Some(&why), private) => {
            match fallback_stop(settings.fallback, &why, &ready_routes().await, arabic) {
                Some(message) => RunEnd::Failed(message),
                None => climb(&inputs, &make_job, &make_alt_job, &Cause::Unavailable(why), arabic, &mut rx, &ctx, &channel, &mut seen, &mut clock).await,
            }
        }
        RunEnd::Failed(message) if rung_gated => {
            climb(&inputs, &make_job, &make_alt_job, &Cause::Failed { driver: kind, message }, arabic, &mut rx, &ctx, &channel, &mut seen, &mut clock).await
        }
        RunEnd::CutOff(why, held) => {
            let allowed = tool.is_none() && may_continue(kind, configured, settings.fallback, private, seen.as_deref());
            carry_on(&inputs, &make_job, why, held, allowed, arabic, &mut rx, &ctx, &channel, &mut seen, &mut clock).await
        }
        other => other,
    };
    // One `run` line in station-log.jsonl: where the time went between the tap and the end.
    clock.done = Some(station::now_ms());
    station::log_run(&inputs.department, inputs.repo.as_deref(), timing.formula.as_deref(), matches!(end, RunEnd::Finished(Ok(()))), &clock);
    if let Some(event) = last_event(&end, kind, private, seen.clone(), arabic) {
        let _ = channel.send(event);
    } else if let RunEnd::CutOff(_, held) = end {
        deliver_all(held, kind, &ctx, &mut seen, &channel);
    }
    Ok(())
}
