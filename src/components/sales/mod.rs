//! sales — the Sales department's screen: what the sales loop writes, and its few hands.
//!
//! Reads (all local files, a missing or broken one is an empty answer, never a panic):
//! `~/.claude/state/sales/today.json`, every `<hogwarts>/scripts/crm/.data/waves/*.proposal.json`,
//! `<hogwarts>/scripts/crm/.data/sales-metrics.json` and `<hogwarts>/scripts/funnel/templates/variants.json`.
//! `<hogwarts>` is `$HOGWARTS_DIR` or `~/hogwarts`.
//!
//! Twenty (the CRM, `https://crm-api.databayt.org`) is read live: school names and the pipeline at render time, a phone only at
//! the click of "Open `WhatsApp`". The key (`TWENTY_API_KEY`) comes from the profile's secrets (or the environment) and stays in Rust;
//! no name, phone or key is logged, stored or returned beyond the one answer asked for.
//!
//! A computer with no `<hogwarts>/scripts/crm/.data` (a teammate's laptop) reads the same state from kun and acts through
//! kun's routes instead, which write to Twenty with the key only kun holds (see `remote.rs`); the Mac keeps all of the above.
//!
//! The commands that act run a hogwarts funnel script, `pnpm --dir <hogwarts> exec tsx scripts/funnel/<script>.ts ...`:
//! `next-wave.ts --approve <wave> --by <login>`, `log.ts --company=<id> --kind=<k> ...` and `render.ts --company=<id>`.
//! No shell, every argument one vector entry, every id, kind and length checked first; PATH starts with
//! `$HOME/.cache/cf-build/pnpm10` (hogwarts refuses pnpm 12). Sending stays the person's act: the app opens `WhatsApp` with the
//! rendered text and only records "sent" when they say so.

pub mod funding;
pub mod crm;
pub mod remote;

mod actions;
mod config;
mod doors;
mod doors_cmd;
mod edit_cmd;
mod email_queue;
mod email_queue_cmd;
mod crm_parse;
mod crm_types;
mod figures;
mod funding_local;
mod lanes;
mod lanes_cmd;
mod line;
mod line_cmd;
mod remote_crm;
mod remote_line;
mod runner;
mod runner_cmd;
mod runner_run;
pub mod runner_cli;
mod metrics;
mod new_cmd;
mod new_today;
mod opening_cmd;
mod out;
mod out_cmd;
mod parse;
mod queries;
mod scorecard;
mod suggest;
mod scripts;
mod today;
mod types;
mod validation;
mod waves;
mod watch;
mod words;
mod words_cmd;

pub use email_queue::{EmailQueue, EmailQueueBrand, EmailQueueRow};
pub use doors::{DoorWeek, DoorsState, OpenLead};
pub use lanes::{LaneControl, LaneRow};
pub use new_today::{NewBrand, NewDay, NewRow, NewSource, NewToday};
pub use out::{OutLane, OutNext, OutSent, OutStatus, OutToday};
pub use suggest::{SuggestTarget, Suggestion};
pub use words::{Bilingual, FunnelBrand, FunnelPart, FunnelStage, Opener};
pub use line::{ChatAction, ChatMessage, ChatRow, LineAction, LineState, MAX_CAP, mask_phone, parse_chats, parse_line, parse_messages};
pub use figures::{bar_width, conv_line, interval, pct, rate_line, step_rate};
pub use scorecard::{Scorecard, scorecard, scored};
pub use config::{IDS_PER_FILTER, KINDS, LOG_KINDS, MAX_NOTE, MAX_TEXT, MAX_TOUCH, OPEN_FILTER};
pub use metrics::{
    Bottleneck, Cash, Conv, Line, LineStep, Metrics, StageStat, VariantStat, Velocity,
    parse_metrics,
};
pub use parse::{
    parse_companies, parse_members, parse_previews, parse_today, parse_wave, sent_ids, with_owners,
    with_previews,
};
pub use queries::read_state;
pub use scripts::{
    approve_args, find_pnpm, log_args, newest_draft, parse_log, parse_render, render_args,
    script_path, tail,
};
pub use types::{
    Approval, Approved, Company, Draft, Logged, Me, Opened, Preview, PreviewVideo, Rendered,
    SalesError, SalesState, Today, TodayRow, Wave, WaveRow,
};
pub use validation::{
    ids_filters, is_open_stage, pct_encode, phone_digits, valid_company_id, valid_wave, wa_url,
    wa_url_text,
};
pub(crate) use queries::{crm_key, open_companies};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("sales")
        .invoke_handler(actions::handler())
        .setup(|_app, _api| {
            // Never anywhere but Windows: the owner's Mac runs the same scripts from launchd.
            if cfg!(windows) {
                tauri::async_runtime::spawn(runner_run::forever());
            }
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "email_queue_test.rs"]
mod email_queue_tests;

#[cfg(test)]
#[path = "doors_test.rs"]
mod doors_tests;

#[cfg(test)]
#[path = "lanes_test.rs"]
mod lanes_tests;

#[cfg(test)]
#[path = "out_test.rs"]
mod out_tests;

#[cfg(test)]
#[path = "words_test.rs"]
mod words_tests;

#[cfg(test)]
#[path = "runner_test.rs"]
mod runner_tests;

#[cfg(test)]
#[path = "live_test.rs"]
mod live_tests;
