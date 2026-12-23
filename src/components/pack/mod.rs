//! pack — builds the working folder an agent runs in.
//!
//! Without a machine profile, `~/.kun/machine/<dept>/` holds a `CLAUDE.md` and `AGENTS.md` generated from the
//! department's `prompt.md` (plus a pointer to kun's own rules), and the pack's skills
//! symlinked in, so every run starts with the right context and nothing else. The folder
//! is rebuilt from kun's checkout on every call, so it is idempotent and never drifts.
//!
//! With a profile (`machines/<login>.json`) the run lives in `~/Kun/<login>/` instead
//! (`workspace.rs`): CLAUDE.md, a generated KNOWLEDGE.md, the profile's skills, a `work/`
//! folder and the `--settings` file that enforces read-only code. The profile's public repos
//! are cloned into the repos root (a setting; `~/Kun/repos/` unless the installer chose another) and only ever fast-forwarded (the `repos` feature). Skill links
//! (`link.rs`) use junctions on Windows.

mod actions;
mod config;
mod folder;
mod formulas;
mod gear;
pub mod guest;
pub mod health;
mod knowledge;
mod lanes;
mod link;
mod meta;
mod paths;
mod policy;
mod rename;
mod routes;
pub mod station;
mod station_args;
mod station_compose;
mod station_film;
mod station_log;
mod station_parse;
mod station_quick;
mod station_run;
mod station_types;
mod types;
mod watch;
mod workspace;

pub use crate::repos::{SyncEvent, SyncState};
pub use config::{
    ASK_FALLBACK, BRAIN_FALLBACK, MAX_LINE_CHARS, MAX_LIST, MAX_ROUTES, MAX_SUFFIX_CHARS,
    MAX_TIMEOUT_SECS, MIN_TIMEOUT_SECS,
};
pub use types::{
    DataClass, Formula, FormulaMeta, Keywords, PackError, PackInfo, PackMeta, QuickAction,
    Route, RunMeta, RunSpec, Sub,
};
pub use paths::{kun_dir, machine_dir, pack_dirs, pack_dirs_in, valid_name, workspace_root};
pub use folder::{
    ask_protocol, brain_rule, company_brief, ending_rule, ensure_in, mcp_env_vars, mcp_servers, workdir,
};
pub use meta::{departments_in, info_in, meta_from, meta_in};
pub use lanes::{LaneSpec, Lanes, parse_lanes, read_lanes};
pub use routes::{find_route, route_flags, route_flags_for, turn_agent, with_agent, with_override};
pub use formulas::{data_class, formula_data, formula_files, formula_header, formula_path, formula_records, formulas_in, parse_formula};
pub use policy::{data_open, data_open_now};
pub use rename::{canonical, same};
pub use workspace::{
    Workspace, ensure_workspace_in, ensure_workspace_with, settings_json, workspace,
};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("pack").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "formulas_test.rs"]
mod formulas_tests;
