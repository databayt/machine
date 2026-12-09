//! providers — the Providers screen's back end: kun's catalog merged with its ledger, and the
//! few actions a row offers (save a key, test, set the pool up). The work itself is kun's: Machine
//! runs `omni.mjs`, `combos.mjs`, `harvest.mjs` and `omniroute.sh` with `<kun>` as the working
//! folder, each under a timeout, and turns a failure into one readable line.
//!
//! A key crosses from JS to Rust once, on submit. It is stored in the OS credential store under the
//! catalog's own account name (the bare name kun's scripts read) and never returned: the view only
//! says whether a provider is connected.

pub use super::providers_run::{
    KunRunner, Runner, Tool, install_gateway, mint_key, open_url, refresh, save, scripts_dir, scripts_present, setup, test,
};

use std::time::Duration;

use serde::Serialize;
use ts_rs::TS;

use super::pool::{self, CatalogProvider, Harvest};

pub const CONNECT_TIMEOUT: Duration = Duration::from_mins(1);
pub const TEST_TIMEOUT: Duration = Duration::from_mins(1);
pub const SETUP_TIMEOUT: Duration = Duration::from_mins(3);
/// `omniroute.sh install` waits up to a minute for the service to answer.
pub const INSTALL_TIMEOUT: Duration = Duration::from_mins(2);
pub(super) const QUICK_TIMEOUT: Duration = Duration::from_secs(90);

/// A row of the Providers screen is one of these.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "model/types.ts")]
pub enum ProviderMode {
    /// A free source that takes a pasted key and joins the pool.
    Pool,
    /// A free source with no key to paste (signed in elsewhere, or keyless).
    Direct,
    /// Approved but off until funded; read-only.
    Paid,
    /// The person's subscription: shown, never offered to the pool.
    Plan,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "model/types.ts")]
pub struct QuotaView {
    pub used: Option<f64>,
    pub limit: Option<f64>,
    pub remaining: Option<f64>,
    pub unit: Option<String>,
    pub resets_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "model/types.ts")]
#[allow(clippy::struct_excessive_bools)] // a wire shape: one flag per thing the row's actions depend on
pub struct ProviderRow {
    pub id: String,
    pub name: String,
    pub tier: String,
    pub mode: ProviderMode,
    pub enabled: bool,
    /// The ledger's status word, or `unknown` before the first harvest.
    pub status: String,
    pub signup: Option<String>,
    /// A key is saved and the provider is connected to the gateway (never the key itself).
    pub key_set: bool,
    /// This provider also takes an account id (Cloudflare).
    pub needs_account: bool,
    /// There is a gateway connection to test.
    pub can_test: bool,
    pub requests: Option<f64>,
    pub success_pct: Option<f64>,
    pub avg_ms: Option<f64>,
    pub quota: Option<QuotaView>,
    pub note: Option<String>,
    /// Paid rows: the approval line.
    pub decide: Option<String>,
    /// Model ids the ledger says are gone or no longer free; empty on an older ledger.
    pub dead: Vec<String>,
    /// What this provider cost today (an estimate); `None` when the ledger does not say.
    pub cost_usd_today: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "model/types.ts")]
pub struct ComboRow {
    pub name: String,
    pub ready: bool,
    pub members: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "model/types.ts")]
pub struct ProvidersView {
    /// `ok`, `down` or `missing`: what answers on the gateway's port now.
    pub gateway: String,
    pub pool_ready: bool,
    pub updated: Option<String>,
    /// The ledger is older than two hours (or its age is unknown).
    pub stale: bool,
    /// kun's pool scripts and Node.js are here, so the actions can run.
    pub scripts_ready: bool,
    /// What the pool cost today across providers (an estimate); `None` when the ledger does not say.
    pub cost_usd_today: Option<f64>,
    pub rows: Vec<ProviderRow>,
    pub combos: Vec<ComboRow>,
    /// Why there are no rows (no catalog), when that is the case.
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "model/types.ts")]
pub struct TestResult {
    pub ok: bool,
    pub latency_ms: Option<f64>,
    pub message: Option<String>,
}

pub(super) fn mode_of(p: &CatalogProvider) -> ProviderMode {
    if p.tier == "plan" || p.via == "claude" {
        ProviderMode::Plan
    } else if p.tier == "paid" {
        ProviderMode::Paid
    } else if p.enabled && p.keychain.is_some() && p.omniroute.is_some() {
        ProviderMode::Pool
    } else {
        ProviderMode::Direct
    }
}

fn row_of(p: &CatalogProvider, ledger: Option<&pool::Row>) -> ProviderRow {
    let mode = mode_of(p);
    let status = match ledger {
        Some(r) if !r.status.is_empty() => r.status.clone(),
        _ if !p.enabled => "off".to_owned(),
        _ => "unknown".to_owned(),
    };
    let key_set = mode == ProviderMode::Pool && !matches!(status.as_str(), "needs-key" | "unknown" | "off");
    let note = ledger
        .and_then(|r| r.note.clone())
        .or_else(|| p.note.clone())
        .or_else(|| (mode == ProviderMode::Direct).then(|| p.login.clone()).flatten());
    ProviderRow {
        id: p.id.clone(),
        name: p.name.clone(),
        tier: p.tier.clone(),
        mode,
        enabled: p.enabled,
        signup: p.signup.clone(),
        key_set,
        needs_account: mode == ProviderMode::Pool && p.account_keychain.is_some(),
        can_test: ledger.is_some_and(|r| r.connection.is_some()),
        requests: ledger.and_then(|r| r.requests),
        success_pct: ledger.and_then(|r| r.success_pct),
        avg_ms: ledger.and_then(|r| r.avg_ms),
        quota: ledger.and_then(|r| r.quota.as_ref()).map(|q| QuotaView {
            used: q.used,
            limit: q.limit,
            remaining: q.remaining,
            unit: q.unit.clone(),
            resets_at: q.resets_at.clone(),
        }),
        note,
        dead: ledger.map(|r| r.dead.clone()).unwrap_or_default(),
        cost_usd_today: ledger.and_then(|r| r.cost_usd_today),
        decide: (mode == ProviderMode::Paid).then(|| p.decide.clone()).flatten(),
        status,
    }
}

/// The catalog's rows in catalog order, each merged with its ledger row. Pure.
#[must_use]
pub fn build_view(
    catalog: &[CatalogProvider],
    harvest: Option<&Harvest>,
    age: Option<Duration>,
    gateway_answers: bool,
    scripts_ready: bool,
) -> ProvidersView {
    let rows = catalog
        .iter()
        .map(|p| row_of(p, harvest.and_then(|h| h.providers.iter().find(|r| r.id == p.id))))
        .collect();
    let gateway = if gateway_answers {
        "ok"
    } else if harvest.is_some_and(|h| h.gateway.status == "missing") {
        "missing"
    } else {
        "down"
    };
    let combos = harvest
        .map(|h| {
            h.combos
                .iter()
                .map(|(name, c)| ComboRow {
                    name: name.clone(),
                    ready: c.ready,
                    members: u32::try_from(c.members.len()).unwrap_or(u32::MAX),
                })
                .collect()
        })
        .unwrap_or_default();
    ProvidersView {
        gateway: gateway.to_owned(),
        pool_ready: harvest.is_some_and(|h| h.pool_ready),
        updated: harvest.and_then(|h| h.updated.clone()),
        stale: harvest.is_some() && age.is_none_or(|a| a > pool::STALE_AFTER),
        scripts_ready,
        cost_usd_today: harvest.and_then(|h| h.totals.cost_usd_today),
        rows,
        combos,
        error: None,
    }
}
