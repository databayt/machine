//! bus — the chat bus behind the door: an agent asks another agent, a picture seat or the chat itself.
//!
//! Contract (frozen, shared with kun): `fixtures/bus.json`. A request names a `target` (`agent:codex`,
//! `image:gemini`, `chat`), a `mode` (`review` by default, `work`) and `from`: the `KUN_BUS_RUN` token the app
//! put in the environment of the agent process that sends it.
//!
//! **The app decides from its own record, never from the request.** Every code-agent process the chat starts
//! is registered under a fresh random token ([`Bus::attach`]); the record holds its chat run, data class,
//! permission mode, driver, folder and depth. A request's `from` is looked up there; a `depth`, `private` or
//! `cwd` field in a request is never read. A token is never logged, never put in an event, a file or an error.
//! The record is removed when the process ends, whatever the way ([`RunGuard`]), and that cancels the runs
//! the process asked for (they are killed and answered `interrupted`).
//!
//! Rules ([`judge`]): no known caller, no request; private work stays on Claude (own sign-in); one hop; a call
//! is a read-only review unless `work` is asked for, and a caller in plan mode cannot ask for it; Hermes has no
//! read-only mode; a profile that fixes the agent fixes who may be called. At most two agent runs and one
//! picture at a time in the whole app. The paid picture seat ([`HUB_SEAT`]) is never an agent's: only the
//! person's own `bus_image` reaches it.

pub use super::{
    bus_hands::{Hands, Runner, targets_json, write_targets},
    bus_pack::pack_error,
    bus_parse::{agent_id, cap, clean_title, is_bus_text, parse_bus},
    bus_picture::{ImageJob, ImageOutcome, ScriptOut, inside, parse_image_stdout, picture_data_url, run_script},
    bus_registry::{Bus, RunGuard, RunInfo, global},
    bus_rules::{CallerCtx, RunRecord, judge},
    bus_run::agent_reply,
    bus_types::{BusImage, BusKind, BusRequest, BusResult, Mode, PanelAnswer, Target},
    config::{AGENT_SECS, AGENTS, BUS_ENV, EVENT, EVENT_TEXT_MAX, HUB_SEAT, IMAGE_LIMIT, IMAGE_SEATS, MAX_AGENT_RUNS, PICTURE_MAX, RATIOS, REPLY_MAX},
};

#[cfg(test)]
#[path = "bus_test.rs"]
mod tests;
