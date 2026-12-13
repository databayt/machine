//! support — the Support place's state and its few hands.
//!
//! Reads what kun's support loop writes (all under ~/.claude/state): `support/cases.json`, `support/bench.json`, `support/kb-today.json` and the run
//! truth of each `support:<job>` in `runs/`. A missing or broken file is an empty answer, never a panic: the loop may not have run yet.
//!
//! The commands that act run `node <kun>/scripts/support/<script>.mjs …` (or `job-run.sh`) with no shell, every argument one vector
//! entry, every name checked against a fixed list or a strict pattern first. The app never sends a `WhatsApp` message
//! itself: [`send`] asks the loop to preview a reply, records a person's yes to its exact text, and a minute timer lets the loop's
//! `outgoing` send one approved reply once the Mac is free; the same module runs the fixes the loop proposes. Drafts are read (and opened in the
//! default editor) only from under `~/.cache/support`.

pub mod reader;
pub mod send;

mod actions;
mod attach;
mod auto;
mod channels;
mod config;
mod desk_cmd;
mod gaps;
mod guides;
mod help_cmd;
mod help_types;
mod jobs;
mod keywords;
mod notify;
mod outcome;
mod reader_status;
mod reader_types;
mod send_check;
mod send_config;
mod send_parse;
mod send_types;
mod parse;
mod queries;
mod queue;
mod reports;
mod run;
mod trace;
mod trial;
mod types;
mod validation;
mod verdict;
mod watch;

pub use config::{CLOSERS, JOBS, LANES, MARKS, STAGES};
pub use queue::{QUEUES, queue_of};
pub use jobs::{JobTone, job_tone};
pub use keywords::derive_keywords;
pub use outcome::{Outcome, parse_outcome};
pub use parse::{
    parse_bench, parse_cases, parse_guides, parse_kb, parse_run, parse_scorecard, parse_wa_chats,
};
pub use queries::{draft_in, formula_in, read_scorecard, read_state, read_state_with, reading_in};
pub use channels::channels_in;
pub use gaps::gaps_in;
pub use guides::{guides_in, videos_in};
pub use help_types::{Channel, ChannelRow, Gap, HelpGuide, HelpVideo, Report};
pub use reports::{STATES as REPORT_STATES, parse_reports};
pub use run::last_json_line;
pub use trial::{GateCheck, GateKey, gate_checks, to_mark};
pub use verdict::{ApplyGate, ApplyWhy, PreviewVerdict, apply_gate, preview_verdict};
pub use types::{
    Baseline, BenchView, Case, CaseList, Gate, GuideSlug, JobRun, KbEntry, KbView, LaneScore, Media,
    Scorecard, StageBench, SupportError, SupportState, WaChat, Week,
};
pub use validation::{
    close_args, job_args, kb_input, kb_input_path, kbdraft_args, mark_args, pin_args, pull_args,
    retire_args, scorecard_args, send_args, valid_id, valid_issue_url,
};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("support")
        .invoke_handler(actions::handler())
        .setup(|_app, _api| {
            tauri::async_runtime::spawn(reader::background());
            tauri::async_runtime::spawn(reader::outgoing_background());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "help_test.rs"]
mod help_tests;

#[cfg(test)]
#[path = "desk_test.rs"]
mod desk_tests;
