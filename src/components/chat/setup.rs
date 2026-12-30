//! Where and how a run starts: its folder, flags, environment and timeout.

use std::path::{Path, PathBuf};

use crate::{
    model::{self, Brain},
    driver::{DriverKind, PermissionMode},
    pack::{self, PackError},
    profile::{self, CodeAccess, OsStore, Resolved},
    sessions,
};

use super::code::{CodeWish, code_clone, code_env, code_extras};
use super::servers::{app_path, mcp_extras};
use super::extras::{brain_extras, job_extras, task_extras, task_setup};
use super::pick::{RunOverride, model_flags};
use super::turn::{resolve_turn, turn_route};
use super::types::ChatError;

/// Where and how a run starts: its folder, extra flags, environment and timeout, plus the turn's
/// permission mode and the prompt suffix its route adds. Blocking (filesystem, keychain).
pub(super) struct RunSetup {
    pub(super) cwd: String,
    pub(super) extras: Vec<String>,
    pub(super) env: Vec<(String, String)>,
    pub(super) timeout: Option<u32>,
    pub(super) permission: PermissionMode,
    pub(super) suffix: String,
    /// The engine lane of the route the turn runs as (shown in the `route` trace event).
    pub(super) lane: Option<String>,
    /// The model route this setup was made for: it is the climb's rung, not always the configured one.
    pub(super) brain: Brain,
}

/// The MCP wiring of one department run: `(extra flags, environment)`.
///
/// The department's own folder already holds `.mcp.json` (`pack::ensure_in`). A teammate's profile
/// workspace is shared by every department, so there the servers go to this run only, as a
/// `--mcp-config` file next to the workspace. The environment carries each `${VAR}` the servers
/// reference; the value is read here, from the OS credential store, and never written to a file.
fn mcp_run(kun: &Path, department: &str, names: &[String], cwd: &str, explicit: bool) -> (Vec<String>, Vec<(String, String)>) {
    let Some(servers) = pack::mcp_servers(kun, names) else {
        return (Vec::new(), Vec::new());
    };
    let mut extras = Vec::new();
    if explicit {
        let file = Path::new(cwd).join(format!(".mcp-{department}.json"));
        let body = serde_json::to_string_pretty(&serde_json::json!({ "mcpServers": servers })).unwrap_or_default();
        if std::fs::write(&file, body + "\n").is_ok() {
            extras.extend(["--mcp-config".to_owned(), file.display().to_string()]);
        }
    }
    let env = pack::mcp_env_vars(&servers)
        .into_iter()
        .filter_map(|var| match var.as_str() {
            "TWENTY_API_KEY" => crate::sales::crm_key().map(|k| (var, k)),
            _ => None,
        })
        .collect();
    (extras, env)
}

#[allow(clippy::too_many_arguments)] // one named input per thing a run depends on
pub(super) fn prepare_run(
    resolved: &Resolved,
    department: &str,
    kind: DriverKind,
    task_id: Option<&str>,
    repo: Option<&str>,
    code: CodeWish,
    root: &Path,
    route: Option<&str>,
    mode: Option<&str>,
    brain: Brain,
    over: &RunOverride,
    sub: Option<&str>,
) -> Result<RunSetup, ChatError> {
    let kun = pack::kun_dir()?;
    // Code mode: the run starts in the repo's own clone (see `code_cwd`).
    // A session resumes only from the folder it began in: one from the generated folder stays there.
    let code = match code {
        CodeWish::Off => None,
        CodeWish::On { session } => code_clone(resolved, kind, repo, task_id.is_some(), root)
            .filter(|dir| session.is_none_or(|id| sessions::cli_has(dir, id))),
    };
    let (cwd, mut extras, mut env) = if let Some(dir) = &code {
        let env = if resolved.explicit {
            profile::secret_env(&OsStore, resolved)?
        } else {
            Vec::new()
        };
        (dir.display().to_string(), Vec::new(), env)
    } else if resolved.explicit {
        let ws = pack::workspace(&resolved.profile)?;
        let names = repo.map_or_else(|| resolved.profile.repos.clone(), |r| vec![r.to_owned()]);
        // A repo that brings a department also brings its rules, skills and agents to the workspace folder.
        pack::guest::link_tools(&ws.dir, repo)?;
        let env = profile::secret_env(&OsStore, resolved)?;
        (
            ws.dir.display().to_string(),
            job_extras(kind, &names, &ws),
            env,
        )
    } else {
        let extras = match repo {
            Some(r) if kind == DriverKind::Claude => {
                vec!["--add-dir".to_owned(), root.join(r).display().to_string()]
            }
            _ => Vec::new(),
        };
        (
            pack::workdir(department)?.display().to_string(),
            extras,
            Vec::new(),
        )
    };
    let code_repo = code.as_ref().and(repo).map(str::to_owned);
    // The rules of the repo the person chose load with the run, wherever it starts.
    if code_repo.is_some() || (repo.is_some() && kind == DriverKind::Claude) {
        env.extend(code_env());
    }
    // The company brain, with or without a profile.
    let brain_dirs = match &code_repo {
        Some(r) => code_extras(kind, r, &kun),
        None => brain_extras(kind, &extras, &kun),
    };
    extras.extend(brain_dirs);
    let meta = pack::meta_in(&kun, department)?;
    // The catalog MCP servers this department opted into (Sales: the CRM). Never in a code run, whose
    // folder is a repo's clone, and never for a driver other than claude.
    if kind == DriverKind::Claude && code.is_none() && !meta.mcp.is_empty() {
        let (add_extras, add_env) = mcp_run(&kun, department, &meta.mcp, &cwd, resolved.explicit);
        extras.extend(add_extras);
        env.extend(add_env);
    }
    let dirs = task_extras(kind, &extras, &pack::pack_dirs(&meta));
    extras.extend(dirs);
    let tagged = task_extras(kind, &extras, &over.dirs);
    extras.extend(tagged);
    let (permission, flags, suffix) = resolve_turn(&meta, kind, route, mode, brain.is_free(), sub)?;
    let lane = turn_route(&meta, route, mode).and_then(|r| r.lane.clone());
    // The person's pick, else the formula's and Settings' model and effort, over the route's, for this run only.
    extras.extend(model_flags(kind, flags, brain.is_free(), over));
    if let Some(id) = task_id {
        let seeded = task_setup(&cwd, id, kind, &extras, &crate::network::host::RealHost, &resolved.profile)?;
        extras.extend(seeded);
    }
    // A free route: start (or adopt) its proxy and point claude at it. Only claude takes it, and a
    // route that is not ready stops the run here, never falling back to Claude.
    if kind == DriverKind::Claude && brain.is_free() {
        let add = model::prepare(brain, resolved, &OsStore)?;
        env = model::merge_env(env, add);
    }
    Ok(RunSetup {
        cwd,
        extras,
        env,
        timeout: meta.timeout_secs,
        permission,
        suffix,
        lane,
        brain,
    })
}

/// Everything needed to prepare a run, kept so a fallback can prepare the same run on another route.
pub(super) struct SetupInputs {
    pub(super) resolved: Resolved,
    pub(super) department: String,
    pub(super) kind: DriverKind,
    pub(super) task_id: Option<String>,
    pub(super) repo: Option<String>,
    pub(super) session: Option<String>,
    pub(super) root: PathBuf,
    pub(super) route: Option<String>,
    pub(super) mode: Option<String>,
    pub(super) over: RunOverride,
    pub(super) sub: Option<String>,
    /// The mode the chat is in (its own, else Settings').
    pub(super) permission: PermissionMode,
}

/// The mode a turn really runs in. Pure.
///
/// A route that plans or only reads keeps its mode: the chat's choice never widens it. The modes are Claude Code's, so
/// another agent keeps the route's. A profile with read-only code is never given `bypass`: its deny rules stop the edit
/// tools, not a script run through the shell.
pub(super) fn permission_for(route: PermissionMode, chosen: PermissionMode, kind: DriverKind, code: CodeAccess) -> PermissionMode {
    if kind != DriverKind::Claude || route.plans() {
        return route;
    }
    if chosen == PermissionMode::Bypass && code == CodeAccess::Read { PermissionMode::Auto } else { chosen }
}

/// The mode a planning turn goes on in once its plan is accepted: the chat's own, or auto when the chat itself is in plan. Pure.
pub(super) fn after_plan(chosen: PermissionMode, code: CodeAccess, free: bool) -> PermissionMode {
    let own = if chosen.plans() { PermissionMode::Auto } else { permission_for(PermissionMode::Auto, chosen, DriverKind::Claude, code) };
    if free && own == PermissionMode::Auto { PermissionMode::AcceptEdits } else { own }
}

impl SetupInputs {
    pub(super) async fn setup(&self, brain: Brain) -> Result<RunSetup, ChatError> {
        self.setup_as(self.kind, brain).await
    }

    /// The same run prepared for another driver (a rung of the fallback ladder).
    pub(super) async fn setup_as(&self, kind: DriverKind, brain: Brain) -> Result<RunSetup, ChatError> {
        let (resolved, department, task_id, repo, session, root, route, mode, over, sub) = (
            self.resolved.clone(),
            self.department.clone(),
            self.task_id.clone(),
            self.repo.clone(),
            self.session.clone(),
            self.root.clone(),
            self.route.clone(),
            self.mode.clone(),
            self.over.for_driver(kind),
            self.sub.clone(),
        );
        let chosen = self.permission;
        tokio::task::spawn_blocking(move || {
            let mut setup = prepare_run(&resolved, &department, kind, task_id.as_deref(), repo.as_deref(), CodeWish::On { session: session.as_deref() }, &root, route.as_deref(), mode.as_deref(), brain, &over, sub.as_deref())?;
            setup.permission = permission_for(setup.permission, chosen, kind, resolved.profile.access.code);
            let free = kind == DriverKind::Claude && brain.is_free();
            // Auto mode needs a Claude model to judge each step: on a free route the person is asked about edits instead.
            if free && setup.permission == PermissionMode::Auto {
                setup.permission = PermissionMode::AcceptEdits;
            }
            let (kun, dir) = (pack::kun_dir().ok(), pack::machine_dir()?);
            if kind == DriverKind::Claude && setup.permission == PermissionMode::Plan {
                let after = after_plan(chosen, resolved.profile.access.code, free);
                setup.env.push((crate::permit::AFTER_ENV.to_owned(), after.flag().to_owned()));
                if after == PermissionMode::Bypass {
                    setup.extras.extend([crate::driver::ALLOW_BYPASS.to_owned(), "on".to_owned()]);
                }
            }
            // The user's own `~/.claude` holds databayt's rules, skills and hooks wherever kun was installed.
            if kind == DriverKind::Claude && crate::space::own() {
                setup.extras.extend([crate::driver::SETTING_SOURCES.to_owned(), "project,local".to_owned()]);
            }
            setup.extras.extend(mcp_extras(kind, free, setup.permission, kun.as_deref(), &dir, app_path().as_deref())?);
            Ok(setup)
        })
        .await
        .map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))?
    }
}

/// The profile workspace's folder and settings file, for a profile that was chosen (the bus hands its deny rules on).
pub(super) async fn workspace_of(resolved: &Resolved) -> Result<Option<(String, String)>, ChatError> {
    if !resolved.explicit {
        return Ok(None);
    }
    let profile = resolved.profile.clone();
    let ws = tokio::task::spawn_blocking(move || pack::workspace(&profile)).await.map_err(|e| ChatError::Pack(PackError::Profile(e.to_string())))??;
    Ok(Some((ws.dir.display().to_string(), ws.settings_file.display().to_string())))
}
