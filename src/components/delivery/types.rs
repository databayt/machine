//! The contract (`GET /api/machine/delivery`, mirrored in `src/lib/contract-delivery.ts`) and the view the page draws.
//! The contract structs tolerate unknown fields; the view adds what the page would otherwise have to work out.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export, export_to = "delivery/types.ts")]
pub enum FlowKind {
    MainOnly,
    PullRequest,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "delivery/types.ts")]
pub enum MainState {
    Green,
    Red,
    Running,
    #[default]
    None,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "delivery/types.ts", rename_all = "camelCase")]
pub struct MainVerdict {
    pub workflow: Option<String>,
    pub state: MainState,
    /// ISO 8601: when `main` took this state.
    pub since: Option<String>,
    pub url: Option<String>,
    pub runs: u32,
    pub passed: u32,
    /// 0..1.
    pub pass_rate: Option<f64>,
    pub hours_red: f64,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "delivery/types.ts")]
pub struct Tiers {
    pub ship: u32,
    pub show: u32,
    pub ask: u32,
    pub none: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "delivery/types.ts", rename_all = "camelCase")]
pub struct PullStats {
    pub merged: u32,
    pub median_lines: Option<f64>,
    /// 0..1.
    pub over400: Option<f64>,
    pub median_open_to_merge_minutes: Option<f64>,
    pub open: u32,
    pub oldest_open_hours: Option<f64>,
    pub tiers: Tiers,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "delivery/types.ts")]
pub enum DoraSource {
    Deployments,
    Releases,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "delivery/types.ts", rename_all = "camelCase")]
pub struct Dora {
    pub source: DoraSource,
    pub deployments: u32,
    pub per_week: f64,
    pub lead_time_hours_median: Option<f64>,
    pub change_fail_rate: Option<f64>,
    pub recovery_hours_median: Option<f64>,
    pub rework_rate: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "delivery/types.ts", rename_all = "camelCase")]
pub struct RepoDelivery {
    pub repo: String,
    pub flow: FlowKind,
    #[serde(default)]
    pub main: MainVerdict,
    #[serde(default)]
    pub pulls: PullStats,
    #[serde(default)]
    pub dora: Option<Dora>,
    #[serde(default)]
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "delivery/types.ts", rename_all = "camelCase")]
pub struct DeliveryReport {
    /// ISO 8601.
    pub generated_at: String,
    pub window_days: u32,
    pub repos: Vec<RepoDelivery>,
}

/// One repo as the page draws it: the contract's row plus how long a red `main` has been red.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "delivery/types.ts", rename_all = "camelCase")]
pub struct RepoView {
    #[serde(flatten)]
    #[ts(flatten)]
    pub delivery: RepoDelivery,
    /// Hours since a red `main` turned red (one decimal); `None` when `main` is not red or `since` is unknown.
    pub red_for_hours: Option<f64>,
}

/// The whole answer, ordered: red repos first, then by name.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "delivery/types.ts", rename_all = "camelCase")]
pub struct DeliveryView {
    pub generated_at: String,
    pub window_days: u32,
    pub repos: Vec<RepoView>,
    /// How many repos have a red `main`.
    pub red: u32,
}
