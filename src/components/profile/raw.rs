use serde::Deserialize;

use super::types::{Access, CatalogAccess, CodeAccess, HomeCard, RepoTag, WorkspaceAccess};
use crate::driver::DriverKind;

#[derive(Debug, Default, Deserialize)]
pub(super) struct ReposFile {
    #[serde(default)]
    pub(super) repos: Vec<RepoTag>,
}

#[derive(Debug, Default, Deserialize)]
pub(super) struct HomeFile {
    #[serde(default)]
    pub(super) cards: Vec<HomeCard>,
}

#[derive(Debug, Deserialize)]
#[serde(default)]
pub(super) struct RawAccess {
    pub(super) code: CodeAccess,
    pub(super) workspace: WorkspaceAccess,
    pub(super) catalog: CatalogAccess,
    pub(super) engine: bool,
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
pub(super) struct RawProfile {
    pub(super) login: String,
    #[serde(default)]
    pub(super) github: Option<String>,
    #[serde(default)]
    pub(super) name: String,
    #[serde(default)]
    pub(super) os: String,
    #[serde(default)]
    pub(super) driver: Option<DriverKind>,
    #[serde(default)]
    pub(super) departments: Vec<String>,
    /// The default among `departments`; missing means the first.
    #[serde(default)]
    pub(super) department: Option<String>,
    #[serde(default)]
    pub(super) repos: Vec<String>,
    #[serde(default)]
    pub(super) access: RawAccess,
    #[serde(default)]
    pub(super) secrets: Vec<String>,
    #[serde(default)]
    pub(super) hidden: Vec<String>,
}
