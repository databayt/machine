use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::{
    driver::DriverKind,
    pack::{PackError, QuickAction, Sub},
    settings::SettingsError,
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
    /// `"sales": "run"`: this computer may send the school outreach itself (`sales::runner`). Never implied by anything else.
    #[serde(default)]
    pub sales: bool,
}

impl Access {
    /// Everything: the founder's machine, and any machine without a profile.
    pub const FULL: Self = Self {
        code: CodeAccess::Write,
        workspace: WorkspaceAccess::Write,
        catalog: CatalogAccess::All,
        engine: true,
        sales: false,
    };
    /// What a profile that omits `access` gets: the least it can.
    pub(super) const LEAST: Self = Self {
        code: CodeAccess::Read,
        workspace: WorkspaceAccess::Write,
        catalog: CatalogAccess::Profile,
        engine: false,
        sales: false,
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
    /// The repo that brings this department: it is shown only while that repo is chosen. `None` for the company's own.
    pub home: Option<String>,
}

/// A repository and its feature blocks, as published in `public/r/kun/repos.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "profile/types.ts")]
pub struct RepoTag {
    pub name: String,
    #[serde(default)]
    pub blocks: Vec<String>,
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
    /// Departments the allowed, cloned repos bring with them. Apart from `departments`, which kun's API and the task queue
    /// read and which only ever holds the company's own.
    pub repo_departments: Vec<Department>,
    /// The default department: the registry's `department` when it is one of `departments`, else
    /// the first. Empty only when the machine has no department at all.
    pub department: String,
    pub repos: Vec<String>,
    pub access: Access,
    /// Catalog ids this machine never sees, even inside its packs (e.g. `skill:edit` on a machine
    /// where that lane is Mac-only). Filtered from the menu, the catalog and the workspace.
    pub hidden: Vec<String>,
}

impl MachineProfile {
    /// The department `name`, the company's or one a repo brings.
    #[must_use]
    pub fn department_named(&self, name: &str) -> Option<&Department> {
        self.departments.iter().chain(&self.repo_departments).find(|d| d.name == name)
    }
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
