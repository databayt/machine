//! The saved shapes: `Settings` and the policies inside it. The names are the keys of settings.json.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::lane_models::{LaneModels, known_lane_models};
use crate::{model::Brain, driver::{DriverKind, PermissionMode}};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(default)]
#[ts(export, export_to = "settings/types.ts")]
#[expect(
    clippy::struct_excessive_bools,
    reason = "settings.json is a flat file of independent switches, read by older and newer builds"
)]
pub struct Settings {
    pub person: String,
    /// The department chosen in Settings. Empty means the machine's registry default. Saving one
    /// the profile does not authorize is refused; reading one it no longer authorizes gives the default.
    pub department: String,
    /// The repository last chosen in the composer, per department (empty or absent = all repos).
    pub repo_by_department: BTreeMap<String, String>,
    pub driver: DriverKind,
    /// The machine profile to load (`machines/<login>.json`); empty means full access.
    pub login: String,
    /// Opt-in: pick up `run:auto` tasks without being asked. Off by default; nothing spawns yet.
    #[serde(rename = "autoRun")]
    pub auto_run: bool,
    /// Which model runs the Claude Code CLI: `claude` (the person's own sign-in, the default) or a
    /// free route (Settings → Model). Missing in older files, which read as `claude`.
    pub brain: Brain,
    /// The shared pool (Machines → this machine): off by default, and only the kinds ticked here
    /// are ever claimed. Missing in older files, which read as off.
    pub share: ShareSettings,
    /// Which Claude model runs are pinned to (Settings → Model): `auto` lets the formula or route decide.
    /// Missing in older files, which read as `auto`.
    pub model_policy: ModelPolicy,
    /// What happens when Claude is unavailable: `auto` moves the run to a ready free route, `ask` stops
    /// and says so, `off` is the normal error. Missing in older files, which read as `auto`.
    pub fallback: FallbackPolicy,
    /// How much a chat's run may do without asking, until the chat changes it (shift+tab). Missing in older files,
    /// which read as `bypass`. A profile with read-only code never gets `bypass` (`chat::setup`).
    pub permission: PermissionMode,
    /// Server mode (Settings → General): the screen goes dark after a chosen time while the computer
    /// keeps working. kun's per-OS script reads `server.minutes` and `server.message` from this
    /// very file, so those two keys must keep their names. Missing in older files, which read as off.
    pub server: ServerSettings,
    /// Who reads a new chat's first message before it goes to Claude: `haiku` (a small cloud model on kun's server), `local`
    /// (a small model on this computer, an optional download; the message never goes to Haiku), `both` (this computer first,
    /// Haiku for what it is unsure about) or `off` (straight on). Missing in older files, which read as `haiku`.
    pub front: FrontMode,
    /// The 2B downloads itself once, on a computer with room (Download turns it on, Remove off). Missing in older files, which read as on.
    pub local_auto: bool,
    /// The awareness block: a new chat's prompt may carry the sprint, the person's own sprint task and who is online.
    /// Missing in older files, which read as on.
    pub aware: bool,
    /// Questions before a run: a new chat may ask what it needs before it starts. Missing in older files, which read as on.
    #[serde(rename = "askFirst")]
    pub ask_first: bool,
    /// The New tab starts by itself when it has everything (it only counts while `askFirst` is on). Missing in older files, which read as on.
    #[serde(rename = "autoStart")]
    pub auto_start: bool,
    /// The chat door: a new chat talks a request over (a guess, three questions at most) before the work starts. Missing in older files, which read as off.
    pub door: bool,
    /// One request: the words and every control are read once and always sent in the standard form (`gate::standard`). Missing in older files, which read as off.
    #[serde(rename = "oneRequest")]
    pub one_request: bool,
    /// The model and effort chosen per intent lane (Settings → Model). Missing in older files, which read as kun's own for every lane.
    #[serde(deserialize_with = "known_lane_models")]
    pub lane_models: LaneModels,
}

/// The times the screen may stay lit before it goes dark in server mode.
pub const SERVER_MINUTES: [u32; 4] = [5, 10, 15, 30];

/// Server mode. `minutes` and `message` are read by kun's script; `enabled` and `takeTasks` are the app's.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(default)]
#[ts(export, export_to = "settings/types.ts")]
pub struct ServerSettings {
    /// What the person last chose: on after a successful apply, off after a rollback.
    pub enabled: bool,
    /// Minutes before the screen goes dark: one of 5, 10, 15, 30. Anything else reads as 10.
    #[serde(deserialize_with = "server_minutes_or_default")]
    pub minutes: u32,
    /// A note on the lock screen. Off by default: the owner does not want one.
    pub message: bool,
    /// A separate opt-in: tasks addressed to this computer run by themselves. Never set by `enabled`.
    #[serde(rename = "takeTasks")]
    pub take_tasks: bool,
}

impl Default for ServerSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            minutes: 10,
            message: false,
            take_tasks: false,
        }
    }
}

/// A saved time that is not one of the four reads as the default instead of failing the whole file.
fn server_minutes_or_default<'de, D: serde::Deserializer<'de>>(d: D) -> Result<u32, D::Error> {
    let raw = serde_json::Value::deserialize(d)?;
    Ok(raw
        .as_u64()
        .and_then(|n| u32::try_from(n).ok())
        .filter(|n| SERVER_MINUTES.contains(n))
        .unwrap_or(10))
}

/// The model Settings pins runs to. Never Fable.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "settings/types.ts")]
pub enum ModelPolicy {
    /// The formula's, else the route's model: Opus 5.5 to plan and at the gates, Sonnet 5.5 to produce.
    #[default]
    Auto,
    Opus,
    Sonnet,
}

impl ModelPolicy {
    /// The model alias a fixed policy forces on a run; `None` for `auto`.
    #[must_use]
    pub fn pinned(self) -> Option<&'static str> {
        match self {
            Self::Auto => None,
            Self::Opus => Some("opus"),
            Self::Sonnet => Some("sonnet"),
        }
    }
}

/// What a run does when Claude is unavailable (usage limit, signed out, no subscription).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "settings/types.ts")]
pub enum FallbackPolicy {
    /// Re-run once on the first ready free route, with a "Note:" line.
    #[default]
    Auto,
    /// Stop and say which free route is ready.
    Ask,
    /// The normal error.
    Off,
}

/// Who reads a new chat's first message before it reaches the person's Claude plan (Settings, beside "Send to").
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "settings/types.ts")]
pub enum FrontMode {
    /// Claude Haiku, on kun's server (`POST /api/machine/front`).
    #[default]
    Haiku,
    /// The 2B on this computer alone. Nothing is sent to Haiku, not even the split of a message that holds several jobs.
    Local,
    /// The 2B first; Haiku when it is unsure, fails or times out, or when the message looks like several jobs.
    Both,
    /// No call: every first message goes straight on, as before the front layer existed.
    Off,
}

/// The pool opt-in. On the wire (heartbeat `share`) it is kun's `shareSchema`, so it is camelCase.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(default, rename_all = "camelCase")]
#[ts(export, export_to = "settings/types.ts")]
pub struct ShareSettings {
    pub enabled: bool,
    /// Job kinds this machine accepts: `transcribe`, `render`, `encode`.
    pub kinds: Vec<String>,
    /// Minutes without a key or mouse before it may claim a job.
    pub idle_minutes: u32,
}

impl Default for ShareSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            kinds: Vec::new(),
            idle_minutes: 10,
        }
    }
}

/// The job kinds a donor may accept (kun's `POOL_KINDS`).
pub const POOL_KINDS: [&str; 3] = ["transcribe", "render", "encode"];

impl Default for Settings {
    fn default() -> Self {
        Self {
            person: String::new(),
            department: String::new(),
            repo_by_department: BTreeMap::new(),
            driver: DriverKind::Claude,
            login: String::new(),
            auto_run: false,
            brain: Brain::Claude,
            share: ShareSettings::default(),
            model_policy: ModelPolicy::Auto,
            fallback: FallbackPolicy::Auto,
            permission: PermissionMode::Bypass,
            server: ServerSettings::default(),
            front: FrontMode::Haiku,
            local_auto: true,
            aware: true,
            ask_first: true,
            auto_start: true,
            door: false,
            one_request: false,
            lane_models: LaneModels::new(),
        }
    }
}
