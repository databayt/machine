//! profile — what this machine is allowed to do.
//!
//! `machines/<login>.json` in the kun checkout describes one teammate's machine: departments,
//! repos, access level and the secret names they may store. `current()` loads the file for the
//! login saved in settings. No login or no file means the full-access default, so the
//! founder's own machine behaves as it always did. A file that exists but cannot be read is an
//! error, never silently full access.
//!
//! This is configuration, not a wall: the person administers their own laptop. The boundary is
//! that they only receive what the profile lists. Secrets live in the OS credential store and
//! never travel to JS: `set_secret` takes a value in, nothing returns one.

use std::{fs, io, path::Path};

use serde::{Deserialize, Serialize};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use ts_rs::TS;

use crate::{
    driver::DriverKind,
    pack::{self, PackError, QuickAction, Sub},
    settings::{self, SettingsError},
};

/// Whether a run may change the repos.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
pub enum CodeAccess {
    Read,
    Write,
}

/// Whether a run may write in its workspace's `work/` folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
pub enum WorkspaceAccess {
    Write,
    None,
}

/// Which catalog items the machine may list and install.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
pub enum CatalogAccess {
    All,
    Profile,
}

/// The access level of a machine.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "profile/types.ts")]
pub struct Access {
    #[ts(inline)]
    pub code: CodeAccess,
    #[ts(inline)]
    pub workspace: WorkspaceAccess,
    #[ts(inline)]
    pub catalog: CatalogAccess,
    pub engine: bool,
}

impl Access {
    /// Everything: the founder's machine, and any machine without a profile.
    pub const FULL: Self = Self {
        code: CodeAccess::Write,
        workspace: WorkspaceAccess::Write,
        catalog: CatalogAccess::All,
        engine: true,
    };
    /// What a profile that omits `access` gets: the least it can.
    const LEAST: Self = Self {
        code: CodeAccess::Read,
        workspace: WorkspaceAccess::Write,
        catalog: CatalogAccess::Profile,
        engine: false,
    };
}

/// One skill a department offers, from its SKILL.md frontmatter.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "profile/types.ts")]
pub struct SkillRef {
    pub name: String,
    pub title: String,
    pub description: String,
}

/// A department the machine works in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "profile/types.ts")]
pub struct Department {
    pub name: String,
    pub title: String,
    pub title_ar: Option<String>,
    pub quick_actions: Vec<QuickAction>,
    /// Sub-departments under this one (`subs` in its pack.json); empty when it has none.
    pub subs: Vec<Sub>,
    pub skills: Vec<SkillRef>,
    /// The kun.databayt.org home cards this department shows — same title, description and icon.
    pub cards: Vec<HomeCard>,
    /// The repos this department works in, each with its feature blocks (the tag cloud's
    /// repository keywords), from `public/r/kun/repos.json`.
    pub repos: Vec<RepoTag>,
}

/// A repository and its feature blocks, as published in `public/r/kun/repos.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "profile/types.ts")]
pub struct RepoTag {
    pub name: String,
    #[serde(default)]
    pub blocks: Vec<String>,
}

#[derive(Debug, Default, Deserialize)]
struct ReposFile {
    #[serde(default)]
    repos: Vec<RepoTag>,
}

/// The repos registry from the kun checkout; empty when it has not been generated.
fn repo_tags(kun: &Path) -> Vec<RepoTag> {
    fs::read_to_string(kun.join("public/r/kun/repos.json"))
        .ok()
        .and_then(|s| serde_json::from_str::<ReposFile>(&s).ok())
        .unwrap_or_default()
        .repos
}

/// One card of the kun.databayt.org home grid, as published in `public/r/kun/home.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "profile/types.ts")]
pub struct HomeCard {
    pub id: String,
    pub title: String,
    pub description: String,
    /// File under `/icons/home/` (the same raster icon the site shows), when it has one.
    pub image: Option<String>,
    /// Path on kun.databayt.org (`/engine/skills`).
    pub href: String,
}

#[derive(Debug, Default, Deserialize)]
struct HomeFile {
    #[serde(default)]
    cards: Vec<HomeCard>,
}

/// The home cards from the kun checkout's registry; empty when it has not been generated.
fn home_cards(kun: &Path) -> Vec<HomeCard> {
    fs::read_to_string(kun.join("public/r/kun/home.json"))
        .ok()
        .and_then(|s| serde_json::from_str::<HomeFile>(&s).ok())
        .unwrap_or_default()
        .cards
}

/// What the UI knows about this machine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "profile/types.ts")]
pub struct MachineProfile {
    pub login: String,
    /// The GitHub login: the profile's `github`, else the kun login.
    pub github: String,
    pub name: String,
    pub os: String,
    pub driver: DriverKind,
    pub departments: Vec<Department>,
    /// The default department: the registry's `department` when it is one of `departments`, else
    /// the first. Empty only when the machine has no department at all.
    pub department: String,
    pub repos: Vec<String>,
    pub access: Access,
    /// Catalog ids this machine never sees, even inside its packs (e.g. `skill:edit` on a machine
    /// where that lane is Mac-only). Filtered from the menu, the catalog and the workspace.
    pub hidden: Vec<String>,
}

/// A loaded profile plus what the UI never sees.
#[derive(Debug, Clone)]
pub struct Resolved {
    pub profile: MachineProfile,
    /// Secret names this machine may store.
    pub secrets: Vec<String>,
    /// The profile fixes the driver; the person cannot pick another.
    pub driver_locked: bool,
    /// A `machines/<login>.json` was found (false for the full-access default).
    pub explicit: bool,
}

#[derive(Debug, Deserialize)]
#[serde(default)]
struct RawAccess {
    code: CodeAccess,
    workspace: WorkspaceAccess,
    catalog: CatalogAccess,
    engine: bool,
}

impl Default for RawAccess {
    fn default() -> Self {
        let a = Access::LEAST;
        Self {
            code: a.code,
            workspace: a.workspace,
            catalog: a.catalog,
            engine: a.engine,
        }
    }
}

#[derive(Debug, Deserialize)]
struct RawProfile {
    login: String,
    #[serde(default)]
    github: Option<String>,
    #[serde(default)]
    name: String,
    #[serde(default)]
    os: String,
    #[serde(default)]
    driver: Option<DriverKind>,
    #[serde(default)]
    departments: Vec<String>,
    /// The default among `departments`; missing means the first.
    #[serde(default)]
    department: Option<String>,
    #[serde(default)]
    repos: Vec<String>,
    #[serde(default)]
    access: RawAccess,
    #[serde(default)]
    secrets: Vec<String>,
    #[serde(default)]
    hidden: Vec<String>,
}

#[derive(Debug, thiserror::Error)]
pub enum ProfileError {
    #[error("login must be lowercase letters, digits and -")]
    BadLogin,
    #[error("profile `{0}` is damaged: {1}")]
    Corrupt(String, String),
    #[error("`{0}` is not a secret this machine may store")]
    NotAllowed(String),
    #[error("secret value is empty, too long or has control characters")]
    BadValue,
    #[error("credential store: {0}")]
    Store(String),
    #[error(transparent)]
    Settings(#[from] SettingsError),
    #[error(transparent)]
    Pack(#[from] PackError),
}

impl Serialize for ProfileError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// A login: lowercase letters, digits and `-`, 1 to 32 characters.
#[must_use]
pub fn valid_login(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 32
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn valid_secret_name(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.chars()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
}

/// A SKILL.md's `name` and `description`; the folder name stands in for a missing `name`.
fn skill_ref(kun: &Path, name: &str) -> Option<SkillRef> {
    let text = fs::read_to_string(kun.join(".claude/skills").join(name).join("SKILL.md")).ok()?;
    let block = text.strip_prefix("---")?;
    let block = &block[..block.find("\n---")?];
    let get = |key: &str| {
        block.lines().find_map(|l| {
            let (k, v) = l.split_once(':')?;
            (k.trim() == key).then(|| v.trim().trim_matches(['"', '\'']).to_owned())
        })
    };
    Some(SkillRef {
        name: name.to_owned(),
        title: get("name").unwrap_or_else(|| name.to_owned()),
        description: get("description").unwrap_or_default(),
    })
}

/// A catalog id: `<type>:<name>`, lowercase.
fn valid_id(s: &str) -> bool {
    s.split_once(':').is_some_and(|(t, n)| {
        !t.is_empty() && t.chars().all(|c| c.is_ascii_lowercase()) && pack::valid_name(n)
    })
}

fn department(kun: &Path, name: &str, hidden: &[String]) -> Result<Department, PackError> {
    let meta = pack::meta_in(kun, name)?;
    let home = home_cards(kun);
    let cards = meta.cards.iter().filter_map(|id| home.iter().find(|c| &c.id == id).cloned()).collect();
    let all_repos = repo_tags(kun);
    let repos = meta
        .repos
        .iter()
        .map(|r| all_repos.iter().find(|t| &t.name == r).cloned().unwrap_or_else(|| RepoTag { name: r.clone(), blocks: Vec::new() }))
        .collect();
    Ok(Department {
        cards,
        repos,
        name: name.to_owned(),
        title: meta.title_en.unwrap_or_else(|| name.to_owned()),
        title_ar: meta.title_ar,
        quick_actions: meta.quick_actions,
        subs: meta.subs,
        skills: meta
            .skills
            .iter()
            .filter(|s| !hidden.contains(&format!("skill:{s}")))
            .filter_map(|s| skill_ref(kun, s))
            .collect(),
    })
}

fn default_os() -> String {
    std::env::consts::OS.to_owned()
}

/// Loads the profile for `login` from `<kun>/machines/`. No login or no file gives the full-access
/// default over every department that ships a pack.
///
/// # Errors
/// On an invalid login, or a profile file that exists but is damaged or names unsafe values.
pub fn resolve_in(
    kun: &Path,
    login: &str,
    fallback_driver: DriverKind,
) -> Result<Resolved, ProfileError> {
    let default = || -> Result<Resolved, ProfileError> {
        let departments = pack::departments_in(kun)
            .iter()
            .map(|d| department(kun, d, &[]))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Resolved {
            profile: MachineProfile {
                login: login.to_owned(),
                github: login.to_owned(),
                name: String::new(),
                os: default_os(),
                driver: fallback_driver,
                department: departments.first().map(|d| d.name.clone()).unwrap_or_default(),
                departments,
                repos: Vec::new(),
                access: Access::FULL,
                hidden: Vec::new(),
            },
            secrets: Vec::new(),
            driver_locked: false,
            explicit: false,
        })
    };
    if login.is_empty() {
        return default();
    }
    if !valid_login(login) {
        return Err(ProfileError::BadLogin);
    }
    let corrupt = |why: String| ProfileError::Corrupt(login.to_owned(), why);
    let text = match fs::read_to_string(kun.join("machines").join(format!("{login}.json"))) {
        Ok(t) => t,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return default(),
        Err(e) => return Err(corrupt(e.to_string())),
    };
    let raw: RawProfile = serde_json::from_str(&text).map_err(|e| corrupt(e.to_string()))?;
    if raw.login != login {
        return Err(corrupt(format!("login field is `{}`", raw.login)));
    }
    if let Some(bad) = raw
        .departments
        .iter()
        .chain(&raw.repos)
        .chain(raw.department.as_ref())
        .find(|n| !pack::valid_name(n))
    {
        return Err(corrupt(format!("unsafe name `{bad}`")));
    }
    if let Some(bad) = raw.secrets.iter().find(|n| !valid_secret_name(n)) {
        return Err(corrupt(format!("bad secret name `{bad}`")));
    }
    if let Some(bad) = raw.hidden.iter().find(|n| !valid_id(n)) {
        return Err(corrupt(format!("bad hidden id `{bad}`")));
    }
    let departments = raw
        .departments
        .iter()
        .map(|d| department(kun, d, &raw.hidden))
        .collect::<Result<Vec<_>, _>>()?;
    let default_department = raw
        .department
        .filter(|d| raw.departments.contains(d))
        .or_else(|| raw.departments.first().cloned())
        .unwrap_or_default();
    let a = raw.access;
    Ok(Resolved {
        profile: MachineProfile {
            github: raw.github.filter(|g| !g.is_empty()).unwrap_or_else(|| raw.login.clone()),
            login: raw.login,
            name: raw.name,
            os: if raw.os.is_empty() {
                default_os()
            } else {
                raw.os
            },
            driver: raw.driver.unwrap_or(fallback_driver),
            department: default_department,
            departments,
            repos: raw.repos,
            access: Access {
                code: a.code,
                workspace: a.workspace,
                catalog: a.catalog,
                engine: a.engine,
            },
            hidden: raw.hidden,
        },
        secrets: raw.secrets,
        driver_locked: raw.driver.is_some(),
        explicit: true,
    })
}

/// The department a run works for: the saved one while this machine may use it, else the
/// profile's default (a stored value that is no longer authorized falls back).
#[must_use]
pub fn effective_department(profile: &MachineProfile, saved: &str) -> String {
    if !saved.is_empty() && profile.departments.iter().any(|d| d.name == saved) {
        saved.to_owned()
    } else {
        profile.department.clone()
    }
}

/// The profile of the login saved in settings, from the local kun checkout.
///
/// # Errors
/// See [`resolve_in`]; also when settings cannot be read.
pub fn current() -> Result<Resolved, ProfileError> {
    let s = settings::load()?;
    resolve_in(&pack::kun_dir()?, &s.login, s.driver)
}

/// A value another tool keeps in the OS credential store (macOS Keychain `service` + `account`), read the
/// way [`OsStore`] reads: through `/usr/bin/security`, never printed. `None` off macOS, when missing or
/// unreadable. The owner's CRM key lives there (`databayt-twenty` / `hogwarts`), not in the app's own store.
#[must_use]
pub fn keychain_get(service: &str, account: &str) -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        mac_keychain::get(service, account).ok().flatten()
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (service, account);
        None
    }
}

/// Whether this machine's profile lets a run work in the repo `name`: the name must be a safe one
/// and either the machine has engine access (the founder, or no profile at all) or the profile lists
/// it. Exact and case-sensitive.
#[must_use]
pub fn repo_allowed(p: &MachineProfile, name: &str) -> bool {
    pack::valid_name(name) && (p.access.engine || p.repos.iter().any(|r| r == name))
}

/// Where secrets live. The real one is the OS credential store; tests use memory.
pub trait SecretStore {
    /// # Errors
    /// When the store refuses the write.
    fn set(&self, account: &str, value: &str) -> Result<(), String>;
    /// # Errors
    /// When the store cannot be read (a missing entry is `Ok(None)`).
    fn get(&self, account: &str) -> Result<Option<String>, String>;
    /// Forgets an entry (a missing one is fine). Stores that cannot delete blank it, and readers
    /// treat a blank value as absent.
    ///
    /// # Errors
    /// When the store refuses.
    fn delete(&self, account: &str) -> Result<(), String> {
        self.set(account, "")
    }
}

/// macOS Keychain, Windows Credential Manager.
pub struct OsStore;

const SERVICE: &str = "org.databayt.kun.machine";

/// On macOS the Keychain is reached through `/usr/bin/security`, not the keyring crate.
/// Our binaries carry no Team ID (dev: self-signed; release: ad hoc), so "Always Allow"
/// files the app under a `cdhash:` partition that every rebuild or update invalidates: the
/// prompt came back after each `tauri dev` rebuild and each Kun.app update. `security` sits in
/// the stable `apple-tool:` partition, so one Always Allow lasts (databayt/machine#24, #25).
#[cfg(target_os = "macos")]
mod mac_keychain {
    use std::io::Write;
    use std::process::{Command, Stdio};

    const NOT_FOUND: i32 = 44;

    fn quote(s: &str) -> String {
        format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""))
    }

    /// The value from `find-generic-password -g`'s stderr line: `password: "plain"`, or
    /// `password: 0x<hex>  "…"` when any byte is outside printable ASCII, or empty.
    pub(super) fn parse(stderr: &str) -> Option<String> {
        let rest = stderr.lines().find_map(|l| l.strip_prefix("password:"))?.trim_start();
        if let Some(hex) = rest.strip_prefix("0x") {
            let hex = hex.split_whitespace().next().unwrap_or("");
            let bytes: Option<Vec<u8>> = (0..hex.len())
                .step_by(2)
                .map(|i| hex.get(i..i + 2).and_then(|b| u8::from_str_radix(b, 16).ok()))
                .collect();
            return bytes.and_then(|b| String::from_utf8(b).ok());
        }
        let rest = rest.trim_end();
        Some(rest.strip_prefix('"').and_then(|r| r.strip_suffix('"')).unwrap_or(rest).to_owned())
    }

    pub(super) fn set(service: &str, account: &str, value: &str) -> Result<(), String> {
        // The value goes over stdin (`security -i`), never argv, so `ps` cannot see it.
        let mut child = crate::quiet::hidden(Command::new("/usr/bin/security"))
            .arg("-i")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;
        let line = format!(
            "add-generic-password -U -s {} -a {} -w {}\n",
            quote(service),
            quote(account),
            quote(value)
        );
        child.stdin.take().ok_or("no stdin")?.write_all(line.as_bytes()).map_err(|e| e.to_string())?;
        let out = child.wait_with_output().map_err(|e| e.to_string())?;
        let err = String::from_utf8_lossy(&out.stderr);
        if out.status.success() && err.trim().is_empty() {
            Ok(())
        } else {
            Err(format!("keychain write failed: {}", err.trim()))
        }
    }

    pub(super) fn get(service: &str, account: &str) -> Result<Option<String>, String> {
        let out = crate::quiet::hidden(Command::new("/usr/bin/security"))
            .args(["find-generic-password", "-s", service, "-a", account, "-g"])
            .stdout(Stdio::null())
            .output()
            .map_err(|e| e.to_string())?;
        match out.status.code() {
            Some(0) => parse(&String::from_utf8_lossy(&out.stderr))
                .map(Some)
                .ok_or_else(|| "keychain read: unreadable value".to_owned()),
            Some(NOT_FOUND) => Ok(None),
            _ => Err(format!("keychain read failed: {}", String::from_utf8_lossy(&out.stderr).trim())),
        }
    }

    pub(super) fn delete(service: &str, account: &str) -> Result<(), String> {
        let out = crate::quiet::hidden(Command::new("/usr/bin/security"))
            .args(["delete-generic-password", "-s", service, "-a", account])
            .output()
            .map_err(|e| e.to_string())?;
        match out.status.code() {
            Some(0 | NOT_FOUND) => Ok(()),
            _ => Err(format!("keychain delete failed: {}", String::from_utf8_lossy(&out.stderr).trim())),
        }
    }
}

#[cfg(target_os = "macos")]
impl SecretStore for OsStore {
    fn set(&self, account: &str, value: &str) -> Result<(), String> {
        mac_keychain::set(SERVICE, account, value)
    }

    fn get(&self, account: &str) -> Result<Option<String>, String> {
        mac_keychain::get(SERVICE, account)
    }

    fn delete(&self, account: &str) -> Result<(), String> {
        mac_keychain::delete(SERVICE, account)
    }
}

#[cfg(not(target_os = "macos"))]
impl SecretStore for OsStore {
    fn set(&self, account: &str, value: &str) -> Result<(), String> {
        keyring::Entry::new(SERVICE, account)
            .and_then(|e| e.set_password(value))
            .map_err(|e| e.to_string())
    }

    fn get(&self, account: &str) -> Result<Option<String>, String> {
        match keyring::Entry::new(SERVICE, account).and_then(|e| e.get_password()) {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    fn delete(&self, account: &str) -> Result<(), String> {
        match keyring::Entry::new(SERVICE, account).and_then(|e| e.delete_credential()) {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

/// Secrets every profile may store, whatever its `secrets` list says: the keys of the free model
/// routes (Settings → Model). Nothing else is loosened.
pub const BUILTIN_SECRETS: [&str; 3] = ["NVIDIA_NIM_API_KEY", "OPENROUTER_API_KEY", "OMNIROUTE_API_KEY"];

pub(crate) fn account(resolved: &Resolved, name: &str) -> String {
    format!("{}/{name}", resolved.profile.login)
}

fn allowed(resolved: &Resolved, name: &str) -> Result<(), ProfileError> {
    if BUILTIN_SECRETS.contains(&name) || resolved.secrets.iter().any(|s| s == name) {
        Ok(())
    } else {
        Err(ProfileError::NotAllowed(name.to_owned()))
    }
}

/// Stores a secret the profile lists. The value is trimmed (a pasted trailing newline breaks keys).
///
/// # Errors
/// When the name is not in the profile, the value is empty, too long or has control characters, or the store fails.
pub fn store_secret(
    store: &impl SecretStore,
    resolved: &Resolved,
    name: &str,
    value: &str,
) -> Result<(), ProfileError> {
    allowed(resolved, name)?;
    let value = value.trim();
    if value.is_empty() || value.len() > 8192 || value.chars().any(char::is_control) {
        return Err(ProfileError::BadValue);
    }
    store
        .set(&account(resolved, name), value)
        .map_err(ProfileError::Store)?;
    // kun's scripts read the bare name, so a model-route key is written there too.
    if BUILTIN_SECRETS.contains(&name) {
        store.set(name, value).map_err(ProfileError::Store)?;
    }
    Ok(())
}

/// Whether a secret the profile lists is stored. Never returns the value.
///
/// # Errors
/// When the name is not in the profile or the store cannot be read.
pub fn secret_present(
    store: &impl SecretStore,
    resolved: &Resolved,
    name: &str,
) -> Result<bool, ProfileError> {
    allowed(resolved, name)?;
    Ok(store
        .get(&account(resolved, name))
        .map_err(ProfileError::Store)?
        .is_some())
}

/// One stored secret the profile may use. The value stays in Rust: only run setup reads it.
///
/// # Errors
/// When the name is not allowed or the store cannot be read.
pub fn read_secret(
    store: &impl SecretStore,
    resolved: &Resolved,
    name: &str,
) -> Result<Option<String>, ProfileError> {
    allowed(resolved, name)?;
    store.get(&account(resolved, name)).map_err(ProfileError::Store)
}

/// Every stored secret of the profile as `(NAME, value)`, for the environment of one run.
///
/// # Errors
/// When the store cannot be read.
pub fn secret_env(
    store: &impl SecretStore,
    resolved: &Resolved,
) -> Result<Vec<(String, String)>, ProfileError> {
    let mut env = Vec::new();
    for name in &resolved.secrets {
        if let Some(v) = store
            .get(&account(resolved, name))
            .map_err(ProfileError::Store)?
        {
            env.push((name.clone(), v));
        }
    }
    Ok(env)
}

/// `profile` — this machine's profile (the full-access default when there is none).
#[tauri::command(async)]
fn profile() -> Result<MachineProfile, ProfileError> {
    current().map(|r| r.profile)
}

/// `set_secret` — stores a secret the profile lists in the OS credential store.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn set_secret(name: String, value: String) -> Result<(), ProfileError> {
    store_secret(&OsStore, &current()?, &name, &value)
}

/// `has_secret` — whether a listed secret is stored. The value never leaves Rust.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn has_secret(name: String) -> Result<bool, ProfileError> {
    secret_present(&OsStore, &current()?, &name)
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("profile")
        .invoke_handler(tauri::generate_handler![profile, set_secret, has_secret])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
