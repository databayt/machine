//! settings — who the teammate is, their machine login, department and agent CLI.
//! Stored in `~/.kun/machine/settings.json` (`KUN_HOME` overrides the base for tests).

use std::{
    collections::BTreeMap,
    fs, io,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use ts_rs::TS;

use crate::{
    brain::Brain,
    driver::{self, DriverKind, DriverStatus},
    profile::MachineProfile,
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(default)]
#[ts(export, export_to = "settings/types.ts")]
#[expect(clippy::struct_excessive_bools, reason = "settings.json is a flat file of independent switches, read by older and newer builds")]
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
        Self { enabled: false, minutes: 10, message: false, take_tasks: false }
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
        Self { enabled: false, kinds: Vec::new(), idle_minutes: 10 }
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
            server: ServerSettings::default(),
            front: FrontMode::Haiku,
            local_auto: true,
            aware: true,
            ask_first: true,
            auto_start: true,
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum SettingsError {
    #[error("name must be at most 80 characters, without control characters")]
    BadPerson,
    #[error("department name is invalid")]
    BadDepartment,
    #[error("this machine is not authorized for that department")]
    Unauthorized,
    #[error("repository name is invalid")]
    BadRepo,
    #[error("login must be lowercase letters, digits and -")]
    BadLogin,
    #[error("sharing: pick known job kinds and 1 to 1440 idle minutes")]
    BadShare,
    #[error("could not find the home folder")]
    NoHome,
    #[error("settings.json is damaged ({0}); fix or delete it")]
    Corrupt(String),
    #[error("{0}")]
    Io(#[from] io::Error),
}

impl Serialize for SettingsError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

impl Settings {
    /// Trims the name and checks every field.
    ///
    /// # Errors
    /// When the name is too long or has control characters, or the department or login is unsafe.
    pub fn validated(mut self) -> Result<Self, SettingsError> {
        self.person = self.person.trim().to_owned();
        if self.person.chars().count() > 80 || self.person.chars().any(char::is_control) {
            return Err(SettingsError::BadPerson);
        }
        if !self.department.is_empty() && !crate::pack::valid_name(&self.department) {
            return Err(SettingsError::BadDepartment);
        }
        if self
            .repo_by_department
            .iter()
            // An empty repo is a saved "all repos".
            .any(|(d, r)| !crate::pack::valid_name(d) || (!r.is_empty() && !crate::pack::valid_name(r)))
        {
            return Err(SettingsError::BadRepo);
        }
        self.login = self.login.trim().to_owned();
        if !self.login.is_empty() && !crate::profile::valid_login(&self.login) {
            return Err(SettingsError::BadLogin);
        }
        if self.share.kinds.iter().any(|k| !POOL_KINDS.contains(&k.as_str()))
            || !(1..=1440).contains(&self.share.idle_minutes)
        {
            return Err(SettingsError::BadShare);
        }
        self.share.kinds.sort();
        self.share.kinds.dedup();
        // A time from the page that is not one of the four is not an error: it reads as the default.
        if !SERVER_MINUTES.contains(&self.server.minutes) {
            self.server.minutes = ServerSettings::default().minutes;
        }
        Ok(self)
    }
}

impl Settings {
    /// Refuses a department the profile does not authorize (empty is the default and always fine).
    ///
    /// # Errors
    /// [`SettingsError::Unauthorized`] when the department is not in the profile's list.
    pub fn authorized_for(&self, profile: &MachineProfile) -> Result<(), SettingsError> {
        if self.department.is_empty()
            || profile.departments.iter().any(|d| d.name == self.department)
        {
            Ok(())
        } else {
            Err(SettingsError::Unauthorized)
        }
    }

    /// Picking the registry's own default stores nothing, so a later change of that default
    /// still reaches this machine.
    #[must_use]
    pub fn normalized(mut self, profile: &MachineProfile) -> Self {
        if self.department == profile.department {
            self.department.clear();
        }
        self
    }

    /// These settings with `department` resolved against the profile: what the app acts on.
    #[must_use]
    pub fn effective(mut self, profile: &MachineProfile) -> Self {
        self.department = crate::profile::effective_department(profile, &self.department);
        self
    }
}

pub(crate) fn machine_dir() -> Result<PathBuf, SettingsError> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Ok(PathBuf::from(p).join("machine")),
        _ => dirs::home_dir()
            .map(|h| h.join(".kun/machine"))
            .ok_or(SettingsError::NoHome),
    }
}

/// Defaults when the file does not exist yet.
///
/// # Errors
/// When the file cannot be read or is damaged.
pub fn load_in(dir: &Path) -> Result<Settings, SettingsError> {
    match fs::read_to_string(dir.join("settings.json")) {
        Ok(s) => serde_json::from_str(&s).map_err(|e| SettingsError::Corrupt(e.to_string())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(e) => Err(e.into()),
    }
}

/// Validates, then writes atomically.
///
/// # Errors
/// On invalid fields or a file failure.
pub fn save_in(dir: &Path, settings: Settings) -> Result<Settings, SettingsError> {
    let settings = settings.validated()?;
    fs::create_dir_all(dir)?;
    let json = serde_json::to_string_pretty(&settings)
        .map_err(|e| SettingsError::Corrupt(e.to_string()))?;
    let tmp = dir.join("settings.json.tmp");
    fs::write(&tmp, json)?;
    fs::rename(&tmp, dir.join("settings.json"))?;
    Ok(settings)
}

/// The saved settings as stored (the department may be empty). See [`load_effective`] for the one to act on.
///
/// # Errors
/// See [`load_in`].
pub fn load() -> Result<Settings, SettingsError> {
    load_in(&machine_dir()?)
}

/// The saved settings with the department resolved against this machine's profile. When the
/// profile cannot be read (kun not cloned yet) the stored value is returned as is.
///
/// # Errors
/// See [`load_in`].
pub fn load_effective() -> Result<Settings, SettingsError> {
    let s = load()?;
    Ok(match crate::profile::current() {
        Ok(r) => s.effective(&r.profile),
        Err(_) => s,
    })
}

/// `load` — the saved settings, or defaults, with the department the machine acts on.
#[tauri::command(async)]
fn load_settings() -> Result<Settings, SettingsError> {
    load_effective()
}

/// `save` — validate, check the department against the profile of the login being saved, store.
/// Without a readable profile (kun not cloned yet) only the name check applies.
#[tauri::command(async)]
fn save(settings: Settings) -> Result<Settings, SettingsError> {
    let mut settings = settings.validated()?;
    if let Ok(r) = crate::pack::kun_dir()
        .map_err(|e| e.to_string())
        .and_then(|k| {
            crate::profile::resolve_in(&k, &settings.login, settings.driver)
                .map_err(|e| e.to_string())
        })
    {
        settings.authorized_for(&r.profile)?;
        settings = settings.normalized(&r.profile);
    }
    save_in(&machine_dir()?, settings)
}

/// `detect` — which agent CLIs are installed here.
#[tauri::command(async)]
fn detect() -> Vec<DriverStatus> {
    driver::detect()
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("settings")
        .invoke_handler(tauri::generate_handler![load_settings, save, detect])
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
