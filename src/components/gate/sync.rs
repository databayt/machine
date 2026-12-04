//! The upload: unsynced prompts go to kun in batches, redacted, and the hub's answer is written back
//! into the ledger as `synced` markers. Pure over [`Api`] and a file, so it is tested against a mock.
//!
//! The hub recomputes `sha256(login "\n" createdAt "\n" raw)` over the raw it receives, which is the raw
//! AFTER redaction, so the hash sent is computed here, at upload time, over the redacted text, with the
//! same `createdAt` string that is sent. Re-posting the same hash upserts (the outcome arrives later).

use std::{collections::HashMap, path::Path};

use serde::{Deserialize, Serialize};

use super::{
    GateError,
    ledger::{self, Entry, Folded, Line},
    redact::redact,
};
use crate::network::api::{Api, post_json};

/// Prompts per request.
pub const BATCH: usize = 200;
/// A prompt still `pending` is held back this long: its outcome usually arrives first.
pub const PENDING_GRACE_SECS: u64 = 600;
pub const ENDPOINT: &str = "/api/machine/prompts";
/// The department of a prompt the gate never routed (kun requires one).
pub const UNROUTED: &str = "unrouted";

/// One prompt as kun takes it. kun's schema takes an absent optional field, never `null`: one `null`
/// (`agent` when the gate had no lead) failed the whole batch with 400, and every prompt after it stayed
/// unsynced. Absent values are left out; a prompt without a department is filed as `unrouted`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Upload {
    pub hash: String,
    pub created_at: String,
    pub department: String,
    pub source: String,
    pub raw: String,
    pub enhanced: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub route: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lane: Option<String>,
    pub skills: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub formula: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sub: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category: Option<String>,
    /// Free text, so each one is redacted; left out when there are none.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub assumptions: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo_named: Option<String>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub refined: bool,
    pub outcome: String,
    pub score: f64,
    pub margin: f64,
    pub ms: u64,
    pub redactions: usize,
}

#[derive(Debug, Serialize)]
struct Body<'a> {
    prompts: &'a [Upload],
}

#[derive(Debug, Deserialize)]
struct Rejected {
    hash: String,
    #[serde(default)]
    reason: String,
}

#[derive(Debug, Default, Deserialize)]
struct Answer {
    #[serde(default)]
    accepted: Vec<String>,
    #[serde(default)]
    rejected: Vec<Rejected>,
}

/// What one sync did.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct Report {
    pub sent: usize,
    pub accepted: usize,
    pub rejected: usize,
}

/// The upload form of a prompt: raw and enhanced redacted, the hash over the redacted raw.
#[must_use]
pub fn upload_of(line: &Line, login: &str) -> Upload {
    let (raw, a) = redact(&line.raw);
    let (enhanced, b) = redact(&line.enhanced);
    let mut extra = 0;
    let assumptions: Vec<String> = line
        .assumptions
        .iter()
        .map(|t| {
            let (t, n) = redact(t);
            extra += n;
            t
        })
        .collect();
    let named = |v: &Option<String>| v.clone().filter(|s| !s.is_empty());
    Upload {
        hash: ledger::hash_of(login, &line.ts, &raw),
        created_at: line.ts.clone(),
        department: line.dept.clone().filter(|d| !d.is_empty()).unwrap_or_else(|| UNROUTED.to_owned()),
        source: line.source.clone(),
        raw,
        enhanced,
        route: line.route.clone(),
        agent: line.agent.clone(),
        lane: line.lane.clone(),
        skills: line.skills.clone(),
        repo: line.repo.clone(),
        formula: named(&line.formula),
        sub: named(&line.sub),
        category: named(&line.category),
        assumptions,
        repo_named: named(&line.repo_named),
        refined: line.refined,
        outcome: line.outcome.clone(),
        score: line.score,
        margin: line.margin,
        ms: line.ms,
        redactions: a + b + extra,
    }
}

/// The prompts that need uploading: unsynced, and not a young `pending` one (`cutoff` is an ISO time).
#[must_use]
pub fn due<'a>(ledger: &'a [Folded], cutoff: &str) -> Vec<&'a Folded> {
    ledger.iter().filter(|f| !(f.line.synced || f.rejected || (f.line.outcome == "pending" && f.line.ts.as_str() > cutoff))).collect()
}

/// Uploads every due prompt, batch by batch. Both answers are final: an accepted and a rejected prompt
/// are marked synced (a rejected one is logged and never retried); a prompt the hub names in neither
/// stays unsynced for the next round.
///
/// # Errors
/// [`GateError::Api`] from the transport (`NoToken` included): the batches already answered stay marked.
pub async fn run(api: &impl Api, path: &Path, login: &str, cutoff: &str) -> Result<Report, GateError> {
    let folded = ledger::load(path);
    let pending = due(&folded, cutoff);
    let mut report = Report::default();
    for batch in pending.chunks(BATCH) {
        let uploads: Vec<Upload> = batch.iter().map(|f| upload_of(&f.line, login)).collect();
        let by_hash: HashMap<&str, &Folded> = uploads.iter().map(|u| u.hash.as_str()).zip(batch.iter().copied()).collect();
        let answer: Answer = post_json(api, ENDPOINT, &Body { prompts: &uploads }).await?;
        report.sent += uploads.len();
        for hash in &answer.accepted {
            if let Some(f) = by_hash.get(hash.as_str()) {
                ledger::append(path, &Entry::Synced { id: f.line.id.clone(), rev: f.rev, result: "accepted".into(), reason: None })?;
                report.accepted += 1;
            }
        }
        for r in &answer.rejected {
            if let Some(f) = by_hash.get(r.hash.as_str()) {
                tracing::warn!("gate: kun rejected prompt {} ({})", f.line.id, r.reason);
                ledger::append(path, &Entry::Synced { id: f.line.id.clone(), rev: f.rev, result: "rejected".into(), reason: Some(r.reason.clone()) })?;
                report.rejected += 1;
            }
        }
    }
    Ok(report)
}
