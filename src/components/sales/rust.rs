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

use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};

use serde::Serialize;
use serde_json::Value;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use tokio::process::Command;
use ts_rs::TS;

use crate::network::api::HttpApi;
use crate::profile::{self, OsStore};

#[path = "funding.rs"]
pub mod funding;
#[path = "crm.rs"]
pub mod crm;
#[path = "remote.rs"]
pub mod remote;

const DEFAULT_TWENTY: &str = "https://crm-api.databayt.org";
const KEY_NAME: &str = "TWENTY_API_KEY";
/// The owner's CRM key in the macOS Keychain: service, account.
const OWNER_KEYCHAIN: (&str, &str) = ("databayt-twenty", "hogwarts");
const APPROVE_TIMEOUT: Duration = Duration::from_mins(2);
const SCRIPT_TIMEOUT: Duration = Duration::from_secs(90);
/// Where the pnpm 10 wrapper lives under the home folder.
const PNPM10: &str = ".cache/cf-build/pnpm10";
/// The kinds `log.ts` records.
pub const LOG_KINDS: [&str; 4] = ["sent", "replied", "paid", "note"];
/// The longest note, in characters.
pub const MAX_NOTE: usize = 500;
/// The longest message text put into a `wa.me` link, in characters.
pub const MAX_TEXT: usize = 4000;
/// The highest touch number accepted.
pub const MAX_TOUCH: u32 = 99;
const HTTP_TIMEOUT: Duration = Duration::from_secs(20);
/// The most pages of 200 companies one read follows.
const MAX_PAGES: usize = 40;
/// The biggest state file the app reads, in bytes.
const MAX_FILE_BYTES: u64 = 8 * 1024 * 1024;
/// The kinds a row of today can be.
pub const KINDS: [&str; 5] = ["reply", "stall", "payment", "warm", "draft"];

#[derive(Debug, thiserror::Error)]
pub enum SalesError {
    #[error("{0}")]
    Bad(String),
    #[error("{0}")]
    Run(String),
}

impl Serialize for SalesError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

fn bad(m: &str) -> SalesError {
    SalesError::Bad(m.to_owned())
}

// ---------------------------------------------------------------------------------------------
// Lenient field readers
// ---------------------------------------------------------------------------------------------

fn text_of(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

fn opt_text(v: &Value, key: &str) -> Option<String> {
    Some(text_of(v, key)).filter(|s| !s.is_empty())
}

fn num(v: &Value, key: &str) -> Option<f64> {
    v.get(key).and_then(Value::as_f64).filter(|n| n.is_finite())
}

fn count(v: &Value, key: &str) -> u32 {
    v.get(key).and_then(Value::as_u64).map_or(0, |n| u32::try_from(n).unwrap_or(u32::MAX))
}

fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key).and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

fn parse_json(text: &str) -> Option<Value> {
    serde_json::from_str::<Value>(text).ok().filter(Value::is_object)
}

/// The text of a file the app may read: a regular file under [`MAX_FILE_BYTES`].
fn read_small(path: &Path) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > MAX_FILE_BYTES {
        return None;
    }
    fs::read_to_string(path).ok()
}

/// A company id as Twenty writes it: a UUID (hex and dashes, 36 characters).
#[must_use]
pub fn valid_company_id(s: &str) -> bool {
    s.len() == 36 && s.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
}

/// A wave id: letters, digits, `-`, `_`, `.`; 1 to 64 characters; never `..` or a leading dot.
#[must_use]
pub fn valid_wave(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && !s.starts_with('.')
        && !s.contains("..")
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

// ---------------------------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------------------------

/// One thing to do today (a row of `today.json`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct TodayRow {
    /// One of [`KINDS`].
    pub kind: String,
    pub company_id: String,
    pub stage: String,
    pub why_en: String,
    pub why_ar: String,
    pub priority: f64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Today {
    pub as_of: Option<String>,
    pub rows: Vec<TodayRow>,
}

/// `today.json`; a row without a valid company id or of an unknown kind is dropped.
#[must_use]
pub fn parse_today(text: &str) -> Today {
    let Some(v) = parse_json(text) else { return Today::default() };
    let rows = list(&v, "rows")
        .iter()
        .filter_map(|r| {
            let kind = text_of(r, "kind");
            let company_id = text_of(r, "companyId");
            if !KINDS.contains(&kind.as_str()) || !valid_company_id(&company_id) {
                return None;
            }
            Some(TodayRow {
                kind,
                company_id,
                stage: text_of(r, "stage"),
                why_en: text_of(r, "why_en"),
                why_ar: text_of(r, "why_ar"),
                priority: num(r, "priority").unwrap_or(0.0),
            })
        })
        .collect();
    Today { as_of: opt_text(&v, "asOf"), rows }
}

// ---------------------------------------------------------------------------------------------
// Wave
// ---------------------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct WaveRow {
    pub company_id: String,
    pub lane: String,
    pub segment: String,
    pub variant_id: String,
    /// The first message went out (from the wave's ledger, or the Mac's push).
    pub sent: bool,
}

/// The message a wave sends: one variant's body, as the sender will see it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub variant_id: String,
    pub lane: String,
    pub lang: String,
    pub body: String,
    /// The video the `{video}` link stands for (only on the CDN), when the body carries that blank.
    pub video: Option<PreviewVideo>,
}

/// The film behind a message's `{video}` blank.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct PreviewVideo {
    pub url: String,
    pub poster: Option<String>,
    pub seconds: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Approval {
    pub by: String,
    pub at: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Wave {
    pub wave: String,
    pub created_at: Option<String>,
    pub lane: String,
    pub size: u32,
    pub rows: Vec<WaveRow>,
    pub approved: Option<Approval>,
    /// The bodies of the variants the rows use (an empty list when the templates file is missing).
    pub previews: Vec<Preview>,
}

/// A proposal file: its rows (without a valid company id they are dropped) and who approved it, if anyone.
#[must_use]
pub fn parse_wave(text: &str) -> Option<Wave> {
    let v = parse_json(text)?;
    let wave = text_of(&v, "wave");
    if !valid_wave(&wave) {
        return None;
    }
    let rows: Vec<WaveRow> = list(&v, "rows")
        .iter()
        .filter(|r| valid_company_id(&text_of(r, "companyId")))
        .map(|r| WaveRow { company_id: text_of(r, "companyId"), lane: text_of(r, "lane"), segment: text_of(r, "segment"), variant_id: text_of(r, "variantId"), sent: r.get("sent").and_then(Value::as_bool).unwrap_or(false) })
        .collect();
    let approved = v.get("approved").filter(|a| a.is_object()).and_then(|a| {
        let by = text_of(a, "by");
        (!by.is_empty()).then(|| Approval { by, at: text_of(a, "at") })
    });
    Some(Wave { wave, created_at: opt_text(&v, "createdAt"), lane: text_of(&v, "lane"), size: u32::try_from(rows.len()).unwrap_or(u32::MAX).max(count(&v, "size")), rows, approved, previews: Vec::new() })
}

/// The only host a preview plays from: a message's video is the company's own film.
const VIDEO_HOST: &str = "https://cdn.databayt.org/";

/// A `video` object read as a preview film: its URL (and poster) must be on the CDN, else there is none.
fn video_of(v: &Value) -> Option<PreviewVideo> {
    let on_cdn = |s: String| (s.starts_with(VIDEO_HOST) && !s.chars().any(char::is_whitespace)).then_some(s);
    let url = on_cdn(text_of(v, "url"))?;
    let poster = v.get("poster").and_then(Value::as_str).and_then(|p| on_cdn(p.to_owned()));
    let seconds = v.get("seconds").and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok());
    Some(PreviewVideo { url, poster, seconds })
}

/// The bodies of the given variant ids from `variants.json` (a body is a string or a list of lines), with the film a `{video}` blank stands for: the variant's own, else the document's `media.video`.
#[must_use]
pub fn parse_previews(text: &str, ids: &[String]) -> Vec<Preview> {
    let Some(v) = parse_json(text) else { return Vec::new() };
    let shared = v.get("media").and_then(|m| m.get("video"));
    list(&v, "variants")
        .iter()
        .filter(|x| ids.contains(&text_of(x, "id")))
        .map(|x| {
            let body = match x.get("body") {
                Some(Value::Array(lines)) => lines.iter().filter_map(Value::as_str).collect::<Vec<_>>().join("\n"),
                Some(Value::String(s)) => s.clone(),
                _ => String::new(),
            };
            let video = if body.contains("{video}") { x.get("video").or(shared).and_then(video_of) } else { None };
            Preview { variant_id: text_of(x, "id"), lane: text_of(x, "lane"), lang: text_of(x, "lang"), body, video }
        })
        .collect()
}

/// Every proposal in `waves/`, oldest first (by `createdAt`, then by file name), each row marked sent from the wave's ledger.
fn proposals(dir: &Path) -> Vec<Wave> {
    let Ok(files) = fs::read_dir(dir) else { return Vec::new() };
    let mut found: Vec<(String, String, Wave)> = files
        .filter_map(Result::ok)
        .filter(|e| e.file_name().to_string_lossy().ends_with(".proposal.json"))
        .filter_map(|e| {
            let mut wave = parse_wave(&read_small(&e.path())?)?;
            let sent = read_small(&dir.join(format!("{}.json", wave.wave))).map(|t| sent_ids(&t)).unwrap_or_default();
            for r in &mut wave.rows {
                r.sent = r.sent || sent.contains(&r.company_id);
            }
            Some((wave.created_at.clone().unwrap_or_default(), e.file_name().to_string_lossy().into_owned(), wave))
        })
        .collect();
    found.sort_by(|a, b| (&a.0, &a.1).cmp(&(&b.0, &b.1)));
    found.into_iter().map(|(_, _, w)| w).collect()
}

/// The schools of a wave ledger whose first message went out: a `sent` row, or a `sent` or `touch` event. A queued card is not a message.
#[must_use]
pub fn sent_ids(ledger: &str) -> Vec<String> {
    let Some(v) = parse_json(ledger) else { return Vec::new() };
    list(&v, "rows")
        .iter()
        .filter(|r| text_of(r, "status") == "sent" || list(r, "events").iter().any(|e| matches!(text_of(e, "kind").as_str(), "sent" | "touch")))
        .map(|r| text_of(r, "companyId"))
        .collect()
}

/// A wave's message texts, from `variants.json`.
#[must_use]
pub fn with_previews(mut w: Wave, variants: Option<&str>) -> Wave {
    let mut ids: Vec<String> = w.rows.iter().map(|r| r.variant_id.clone()).collect();
    ids.sort();
    ids.dedup();
    w.previews = variants.map(|t| parse_previews(t, &ids)).unwrap_or_default();
    w
}

// ---------------------------------------------------------------------------------------------
// Metrics (the funnel and the templates)
// ---------------------------------------------------------------------------------------------

/// A conversion rate with its interval and the number it stands on.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct Conv {
    pub rate: f64,
    pub lo: f64,
    pub hi: f64,
    pub n: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct StageStat {
    pub id: String,
    pub label_en: String,
    pub label_ar: String,
    pub count: u32,
    pub conv: Option<Conv>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Velocity {
    pub from: String,
    pub to: String,
    pub median_days: Option<f64>,
    pub n: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct VariantStat {
    pub id: String,
    pub lane: String,
    pub active: bool,
    pub sent: u32,
    pub replied: u32,
    pub rate: Option<f64>,
    pub lo: Option<f64>,
    pub hi: Option<f64>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Cash {
    pub quoted_sar: f64,
    pub collected_sar: f64,
    pub pipeline_sar: f64,
    pub prob_source: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Bottleneck {
    pub stage: String,
    pub conv: Option<f64>,
    pub prior: Option<f64>,
    pub score: f64,
    pub lever_en: String,
    pub lever_ar: String,
    pub action: String,
}

/// One step of the sales line: how many schools, and the share of the step before that gets here, measured or only expected.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct LineStep {
    pub id: String,
    pub count: u32,
    /// Measured, once enough schools entered the step.
    pub rate: Option<Conv>,
    /// An assumption, until it is measured.
    pub expected: Option<f64>,
}

/// The sales line and its math (hogwarts `src/lib/funnel/line.ts` computes it).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub steps: Vec<LineStep>,
    /// Where the open and paying schools came from.
    pub from_wave: u32,
    pub from_chat: u32,
    pub from_people: u32,
    /// First messages needed for one paying school.
    pub per_paying: f64,
    /// Schools that can still get a first message, and what they are expected to bring.
    pub reachable: u32,
    pub expected_paying: f64,
    pub expected_sar: f64,
    /// At least one rate is still an assumption.
    pub assumed: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Metrics {
    pub as_of: Option<String>,
    pub stages: Vec<StageStat>,
    pub velocity: Vec<Velocity>,
    pub variants: Vec<VariantStat>,
    pub cash: Option<Cash>,
    /// Worst first (the file's order is kept; the screen sorts by score).
    pub bottlenecks: Vec<Bottleneck>,
    /// None when the file is older than the line, or the CRM did not answer when it was written.
    pub line: Option<Line>,
}

fn line_of(v: &Value) -> Option<Line> {
    let l = v.get("line").filter(|l| l.is_object())?;
    let none = Value::Null;
    let (sources, math) = (l.get("sources").unwrap_or(&none), l.get("math").unwrap_or(&none));
    let steps: Vec<LineStep> = list(l, "steps")
        .iter()
        .filter(|s| !text_of(s, "id").is_empty())
        .map(|s| LineStep { id: text_of(s, "id"), count: count(s, "count"), rate: conv_at(s, "rate"), expected: num(s, "expected") })
        .collect();
    (!steps.is_empty()).then(|| Line {
        steps,
        from_wave: count(sources, "wave"),
        from_chat: count(sources, "chat"),
        from_people: count(sources, "people"),
        per_paying: num(math, "perPaying").unwrap_or(0.0),
        reachable: count(math, "reachable"),
        expected_paying: num(math, "expectedPaying").unwrap_or(0.0),
        expected_sar: num(math, "expectedSAR").unwrap_or(0.0),
        assumed: math.get("assumed").and_then(Value::as_bool).unwrap_or(true),
    })
}

fn conv_of(v: &Value) -> Option<Conv> {
    conv_at(v, "conv")
}

fn conv_at(v: &Value, key: &str) -> Option<Conv> {
    let c = v.get(key).filter(|c| c.is_object())?;
    Some(Conv { rate: num(c, "rate")?, lo: num(c, "lo").unwrap_or(0.0), hi: num(c, "hi").unwrap_or(1.0), n: count(c, "n") })
}

/// `sales-metrics.json`; a stage without an id is dropped.
#[must_use]
pub fn parse_metrics(text: &str) -> Metrics {
    let Some(v) = parse_json(text) else { return Metrics::default() };
    Metrics {
        as_of: opt_text(&v, "asOf"),
        stages: list(&v, "stages")
            .iter()
            .filter(|s| !text_of(s, "id").is_empty())
            .map(|s| StageStat { id: text_of(s, "id"), label_en: text_of(s, "label_en"), label_ar: text_of(s, "label_ar"), count: count(s, "count"), conv: conv_of(s) })
            .collect(),
        velocity: list(&v, "velocity")
            .iter()
            .map(|x| Velocity { from: text_of(x, "from"), to: text_of(x, "to"), median_days: num(x, "medianDays"), n: count(x, "n") })
            .collect(),
        variants: list(&v, "variants")
            .iter()
            .filter(|x| !text_of(x, "id").is_empty())
            .map(|x| VariantStat {
                id: text_of(x, "id"),
                lane: text_of(x, "lane"),
                active: x.get("active").and_then(Value::as_bool).unwrap_or(false),
                sent: count(x, "sent"),
                replied: count(x, "replied"),
                rate: num(x, "rate"),
                lo: num(x, "lo"),
                hi: num(x, "hi"),
            })
            .collect(),
        cash: v.get("cash").filter(|c| c.is_object()).map(|c| Cash {
            quoted_sar: num(c, "quotedSAR").unwrap_or(0.0),
            collected_sar: num(c, "collectedSAR").unwrap_or(0.0),
            pipeline_sar: num(c, "pipelineSAR").unwrap_or(0.0),
            prob_source: text_of(c, "probSource"),
        }),
        bottlenecks: list(&v, "bottlenecks")
            .iter()
            .filter(|b| !text_of(b, "stage").is_empty())
            .map(|b| Bottleneck {
                stage: text_of(b, "stage"),
                conv: num(b, "conv"),
                prior: num(b, "prior"),
                score: num(b, "score").unwrap_or(0.0),
                lever_en: text_of(b, "lever_en"),
                lever_ar: text_of(b, "lever_ar"),
                action: text_of(b, "action"),
            })
            .collect(),
        line: line_of(&v),
    }
}

// ---------------------------------------------------------------------------------------------
// State: what the loop wrote
// ---------------------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct SalesState {
    pub today: Today,
    /// Every wave, oldest first: the app shows the ones still to approve or to send.
    pub waves: Vec<Wave>,
    pub metrics: Metrics,
}

/// The hogwarts checkout: `$HOGWARTS_DIR`, else `<home>/hogwarts`.
fn hogwarts_dir(home: &Path) -> PathBuf {
    std::env::var("HOGWARTS_DIR").ok().map(|d| d.trim().to_owned()).filter(|d| !d.is_empty()).map_or_else(|| home.join("hogwarts"), PathBuf::from)
}

/// Everything the screen reads from disk. Never fails.
#[must_use]
pub fn read_state(claude: &Path, hogwarts: &Path) -> SalesState {
    let today = read_small(&claude.join("state/sales/today.json")).map(|t| parse_today(&t)).unwrap_or_default();
    let data = hogwarts.join("scripts/crm/.data");
    let metrics = read_small(&data.join("sales-metrics.json")).map(|t| parse_metrics(&t)).unwrap_or_default();
    let variants = read_small(&hogwarts.join("scripts/funnel/templates/variants.json"));
    let waves = proposals(&data.join("waves")).into_iter().map(|w| with_previews(w, variants.as_deref())).collect();
    SalesState { today, waves, metrics }
}

// ---------------------------------------------------------------------------------------------
// Twenty: names, the pipeline, a phone at the click
// ---------------------------------------------------------------------------------------------

/// A company as the screen needs it: no phone, no email.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Company {
    pub id: String,
    pub name: String,
    pub stage: String,
    /// The CRM workspace member who owns the account (`accountOwnerId`); empty when nobody does. An id, never a contact detail.
    pub owner_id: String,
    /// That member's display name, from the workspace members list; empty when unknown.
    pub owner: String,
}

/// Stages that are not an open deal: the cold list and the lost.
#[must_use]
pub fn is_open_stage(stage: &str) -> bool {
    let s = stage.trim().to_ascii_uppercase();
    !s.is_empty() && s != "COLD" && s != "LOST"
}

/// One page of `companies`: the records and the cursor of the next page, if any.
#[must_use]
pub fn parse_companies(text: &str) -> (Vec<Company>, Option<String>) {
    let Some(v) = parse_json(text) else { return (Vec::new(), None) };
    let rows = v.get("data").and_then(|d| d.get("companies")).or_else(|| v.get("companies")).and_then(Value::as_array).map_or(&[][..], Vec::as_slice);
    let companies = rows
        .iter()
        .filter(|c| valid_company_id(&text_of(c, "id")))
        .map(|c| Company {
            id: text_of(c, "id"),
            name: text_of(c, "name"),
            stage: text_of(c, "stage").to_ascii_uppercase(),
            // Twenty says `accountOwnerId`; kun's route says `ownerId` and already carries the owner's name.
            owner_id: Some(text_of(c, "accountOwnerId")).filter(|o| !o.is_empty()).unwrap_or_else(|| text_of(c, "ownerId")),
            owner: text_of(c, "owner"),
        })
        .collect();
    let info = v.get("pageInfo");
    let next = info
        .filter(|i| i.get("hasNextPage").and_then(Value::as_bool).unwrap_or(false))
        .and_then(|i| i.get("endCursor"))
        .and_then(Value::as_str)
        .filter(|c| !c.is_empty())
        .map(str::to_owned);
    (companies, next)
}

/// Workspace member id → display name, from a `workspaceMembers` page. Only the id and the name are read: no email, no avatar.
#[must_use]
pub fn parse_members(text: &str) -> HashMap<String, String> {
    let Some(v) = parse_json(text) else { return HashMap::new() };
    let rows = v.get("data").and_then(|d| d.get("workspaceMembers")).or_else(|| v.get("workspaceMembers")).and_then(Value::as_array).map_or(&[][..], Vec::as_slice);
    rows.iter()
        .filter_map(|m| {
            let name = m.get("name").map(|n| format!("{} {}", text_of(n, "firstName"), text_of(n, "lastName"))).unwrap_or_default();
            let name = name.trim().to_owned();
            let id = text_of(m, "id");
            (!id.is_empty() && !name.is_empty()).then_some((id, name))
        })
        .collect()
}

/// Fills each company's owner name from the members; a company whose owner is not listed keeps its id and no name.
#[must_use]
pub fn with_owners<S: std::hash::BuildHasher>(mut companies: Vec<Company>, members: &HashMap<String, String, S>) -> Vec<Company> {
    for c in &mut companies {
        if let (true, Some(n)) = (c.owner.is_empty(), members.get(&c.owner_id)) {
            c.owner.clone_from(n);
        }
    }
    companies
}

/// The `WhatsApp` digits of a company record: `schoolPhone`, else the `phones` composite. Empty when it has none.
#[must_use]
pub fn phone_digits(text: &str) -> String {
    let Some(v) = parse_json(text) else { return String::new() };
    let c = v.get("data").and_then(|d| d.get("company")).unwrap_or(&v);
    let digits = |s: &str| s.chars().filter(char::is_ascii_digit).collect::<String>();
    let direct = digits(&text_of(c, "schoolPhone"));
    if !direct.is_empty() {
        return direct;
    }
    let Some(p) = c.get("phones").filter(|p| p.is_object()) else { return String::new() };
    let number = digits(&text_of(p, "primaryPhoneNumber"));
    if number.is_empty() {
        return String::new();
    }
    let code = digits(&text_of(p, "primaryPhoneCallingCode"));
    if number.starts_with(&code) && number.len() > 10 { number } else { format!("{code}{number}") }
}

/// Percent-encodes every byte that is not unreserved (UTF-8 bytes of Arabic included).
#[must_use]
pub fn pct_encode(text: &str) -> String {
    text.bytes().map(|b| if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// The `https://wa.me/<digits>` address; none for fewer than 7 or more than 15 digits (the E.164 range).
#[must_use]
pub fn wa_url(digits: &str) -> Option<String> {
    (digits.len() >= 7 && digits.len() <= 15 && digits.chars().all(|c| c.is_ascii_digit())).then(|| format!("https://wa.me/{digits}"))
}

/// [`wa_url`] with `?text=<encoded>` when there is text; none for a blank or over-long text.
#[must_use]
pub fn wa_url_text(digits: &str, text: Option<&str>) -> Option<String> {
    let base = wa_url(digits)?;
    match text.map(str::trim_end) {
        None | Some("") => Some(base),
        Some(t) if t.chars().count() > MAX_TEXT => None,
        Some(t) => Some(format!("{base}?text={}", pct_encode(t))),
    }
}

fn twenty_base() -> String {
    std::env::var("TWENTY_API_URL").ok().map(|u| u.trim().trim_end_matches('/').to_owned()).filter(|u| u.starts_with("https://")).unwrap_or_else(|| DEFAULT_TWENTY.to_owned())
}

/// The CRM key for a Sales session's MCP server: the value `TWENTY_API_KEY` takes in that child's
/// environment only (see `chat`), `None` when this machine has none.
#[must_use]
pub(crate) fn crm_key() -> Option<String> {
    twenty_key().ok()
}

/// The Twenty key: the profile's secret first, then the environment, then the owner's Keychain. Never leaves Rust.
fn twenty_key() -> Result<String, SalesError> {
    let from_profile = profile::current().ok().and_then(|r| profile::read_secret(&OsStore, &r, KEY_NAME).ok().flatten());
    from_profile
        .or_else(|| std::env::var(KEY_NAME).ok())
        // The owner's key sits in his Keychain, where every other tool of his reads it.
        .or_else(|| profile::keychain_get(OWNER_KEYCHAIN.0, OWNER_KEYCHAIN.1))
        .map(|k| k.trim().to_owned())
        .filter(|k| !k.is_empty())
        .ok_or_else(|| bad("the CRM key is not set on this machine (TWENTY_API_KEY)"))
}

async fn twenty_get(client: &reqwest::Client, key: &str, path: &str) -> Result<String, SalesError> {
    let res = client
        .get(format!("{}/rest/{path}", twenty_base()))
        .bearer_auth(key)
        .send()
        .await
        .map_err(|_| SalesError::Run("could not reach the CRM".to_owned()))?;
    if !res.status().is_success() {
        return Err(SalesError::Run(format!("the CRM answered {}", res.status().as_u16())));
    }
    res.text().await.map_err(|_| SalesError::Run("could not read the CRM answer".to_owned()))
}

fn client() -> Result<reqwest::Client, SalesError> {
    reqwest::Client::builder().timeout(HTTP_TIMEOUT).build().map_err(|_| SalesError::Run("could not start the network client".to_owned()))
}

/// The companies Twenty returns for one REST `filter`, every page of them. The filter runs on the
/// server: reading all ~4,000 companies to keep a handful took about a minute and timed out the names.
async fn companies_where(filter: &str) -> Result<Vec<Company>, SalesError> {
    let (key, http) = (twenty_key()?, client()?);
    let mut out = Vec::new();
    let mut cursor: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let mut path = format!("companies?limit=200&depth=0&filter={}", pct_encode(filter));
        if let Some(c) = &cursor {
            // Cursors are opaque (base64): encode what is not unreserved.
            path.push_str("&starting_after=");
            path.push_str(&pct_encode(c));
        }
        let (rows, next) = parse_companies(&twenty_get(&http, &key, &path).await?);
        out.extend(rows);
        match next {
            Some(n) => cursor = Some(n),
            None => break,
        }
    }
    // Owners are names the screen shows, not something a row needs to load: a failed members read leaves them blank.
    let has_owners = out.iter().any(|c| !c.owner_id.is_empty());
    if has_owners && let Ok(text) = twenty_get(&http, &key, "workspaceMembers?limit=200&depth=0").await {
        out = with_owners(out, &parse_members(&text));
    }
    Ok(out)
}

/// The most ids one `id[in]` filter carries (it rides in the query string).
pub const IDS_PER_FILTER: usize = 50;

/// `id[in]:[a,b]` for each run of at most [`IDS_PER_FILTER`] valid ids; none for none.
#[must_use]
pub fn ids_filters(ids: &[String]) -> Vec<String> {
    let valid: Vec<&str> = ids.iter().map(String::as_str).filter(|i| valid_company_id(i)).collect();
    valid.chunks(IDS_PER_FILTER).map(|c| format!("id[in]:[{}]", c.join(","))).collect()
}

/// The open stages, as Twenty filters them (REST has no `nin`).
pub const OPEN_FILTER: &str = "and(stage[neq]:COLD,stage[neq]:LOST)";

// ---------------------------------------------------------------------------------------------
// The funnel scripts: no shell, GUI-safe PATH with pnpm 10 first
// ---------------------------------------------------------------------------------------------

/// The argument vector after `pnpm`: `--dir <hogwarts> exec tsx scripts/funnel/<script>.ts <rest...>`.
fn funnel_args(hogwarts: &Path, script: &str, rest: &[String]) -> Vec<String> {
    let mut args: Vec<String> = ["--dir", &hogwarts.display().to_string(), "exec", "tsx", &format!("scripts/funnel/{script}.ts")].map(str::to_owned).to_vec();
    args.extend(rest.iter().cloned());
    args
}

/// The argument vector for approving: `... next-wave.ts --approve <wave> --by <login>`.
///
/// # Errors
/// When the wave id or the login is not a plain name.
pub fn approve_args(hogwarts: &Path, wave: &str, login: &str) -> Result<Vec<String>, SalesError> {
    if !valid_wave(wave) {
        return Err(bad("not a wave id"));
    }
    if !profile::valid_login(login) {
        return Err(bad("this machine has no valid login to approve with"));
    }
    Ok(funnel_args(hogwarts, "next-wave", &["--approve".to_owned(), wave.to_owned(), "--by".to_owned(), login.to_owned()]))
}

/// What the log script takes, checked; every value is one vector entry (`--note=<text>` so a leading dash is only text).
///
/// # Errors
/// When the company id, kind, login, note, wave or touch is not acceptable.
pub fn log_args(hogwarts: &Path, company_id: &str, kind: &str, login: &str, note: Option<&str>, wave: Option<&str>, touch: Option<u32>) -> Result<Vec<String>, SalesError> {
    if !valid_company_id(company_id) {
        return Err(bad("not a company id"));
    }
    if !LOG_KINDS.contains(&kind) {
        return Err(bad("not a kind of touch"));
    }
    if !profile::valid_login(login) {
        return Err(bad("this machine has no valid login to record with"));
    }
    let mut rest = vec![format!("--company={company_id}"), format!("--kind={kind}"), format!("--by={login}")];
    if let Some(n) = note.map(str::trim).filter(|n| !n.is_empty()) {
        if n.chars().count() > MAX_NOTE {
            return Err(bad("the note is too long (500 characters at most)"));
        }
        if n.chars().any(|c| c == '\0' || (c.is_control() && c != '\n' && c != '\t')) {
            return Err(bad("the note has a character that cannot be saved"));
        }
        rest.push(format!("--note={n}"));
    }
    if let Some(w) = wave {
        if !valid_wave(w) {
            return Err(bad("not a wave id"));
        }
        rest.push(format!("--wave={w}"));
    }
    if let Some(t) = touch {
        if !(1..=MAX_TOUCH).contains(&t) {
            return Err(bad("not a touch number"));
        }
        rest.push(format!("--touch={t}"));
    }
    Ok(funnel_args(hogwarts, "log", &rest))
}

/// The argument vector for rendering a school's next message.
///
/// # Errors
/// When the company id is not a UUID.
pub fn render_args(hogwarts: &Path, company_id: &str) -> Result<Vec<String>, SalesError> {
    if !valid_company_id(company_id) {
        return Err(bad("not a company id"));
    }
    Ok(funnel_args(hogwarts, "render", &[format!("--company={company_id}")]))
}

/// What an approval printed: its exit was zero, or `sales_approve` would have failed.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct Approved {
    pub stdout: String,
}

/// What `log.ts` recorded.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Logged {
    pub wave: Option<String>,
    pub event: String,
    pub stage: Option<String>,
}

/// What `render.ts` answered for one school: not approved (no text), or the text of the wave's next touch.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Rendered {
    pub approved: bool,
    pub wave: Option<String>,
    pub lane: Option<String>,
    pub variant_id: Option<String>,
    pub touch: Option<u32>,
    pub text: Option<String>,
}

/// What opening `WhatsApp` did: whether the wave's text went in, and the wave and touch a "sent" is recorded against.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    pub with_text: bool,
    pub wave: Option<String>,
    pub touch: Option<u32>,
    /// Why the text is missing when rendering failed (the chat was still opened without it).
    pub render_error: Option<String>,
}

/// A saved draft, read-only.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub wave: String,
    pub touch: u32,
    pub text: String,
}

/// The last `max` characters of a run's output (the end is where the answer is).
#[must_use]
pub fn tail(text: &str, max: usize) -> String {
    let t = text.trim();
    let n = t.chars().count();
    if n <= max { t.to_owned() } else { t.chars().skip(n - max).collect() }
}

/// The last line of stdout that is a JSON object (a package manager may print a banner before it).
fn last_json_line(text: &str) -> Option<Value> {
    text.lines().rev().map(str::trim).filter(|l| l.starts_with('{')).find_map(parse_json)
}

/// The answer object of a script that prints one JSON line: `{"ok":true,...}` is returned; `{"ok":false,"error":..}` and anything else is an error.
fn script_answer(text: &str, what: &str) -> Result<Value, SalesError> {
    let Some(v) = last_json_line(text) else { return Err(SalesError::Run(format!("the {what} script printed no answer"))) };
    match v.get("ok").and_then(Value::as_bool) {
        Some(true) => Ok(v),
        Some(false) => Err(SalesError::Run(opt_text(&v, "error").map_or_else(|| format!("the {what} script failed"), |e| tail(&e, 300)))),
        None => Err(SalesError::Run(format!("the {what} script printed no answer"))),
    }
}

/// `log.ts`'s one JSON line.
///
/// # Errors
/// When it said `ok: false` or printed nothing usable.
pub fn parse_log(text: &str) -> Result<Logged, SalesError> {
    let v = script_answer(text, "log")?;
    let event = text_of(&v, "event");
    if event.is_empty() {
        return Err(SalesError::Run("the log script printed no answer".to_owned()));
    }
    Ok(Logged { wave: opt_text(&v, "wave").filter(|w| valid_wave(w)), event, stage: opt_text(&v, "stage") })
}

/// `render.ts`'s one JSON line.
///
/// # Errors
/// When it said `ok: false`, printed nothing usable, or approved a message with no text.
pub fn parse_render(text: &str) -> Result<Rendered, SalesError> {
    let v = script_answer(text, "render")?;
    if v.get("approved").and_then(Value::as_bool) != Some(true) {
        return Ok(Rendered::default());
    }
    let body = opt_text(&v, "text").filter(|t| !t.trim().is_empty()).ok_or_else(|| SalesError::Run("the render script returned no text".to_owned()))?;
    let wave = opt_text(&v, "wave").filter(|w| valid_wave(w)).ok_or_else(|| SalesError::Run("the render script returned no wave".to_owned()))?;
    let touch = v.get("touch").and_then(Value::as_u64).and_then(|t| u32::try_from(t).ok()).filter(|t| (1..=MAX_TOUCH).contains(t));
    Ok(Rendered { approved: true, wave: Some(wave), lane: opt_text(&v, "lane"), variant_id: opt_text(&v, "variantId"), touch, text: Some(body) })
}

/// The newest draft of a company under `drafts/<wave>/<companyId>-t<n>.md`: by modified time, then touch, then wave name.
#[must_use]
pub fn newest_draft(drafts: &Path, company_id: &str) -> Option<Draft> {
    if !valid_company_id(company_id) {
        return None;
    }
    let prefix = format!("{company_id}-t");
    let mut found: Vec<(std::time::SystemTime, u32, String, PathBuf)> = Vec::new();
    for dir in fs::read_dir(drafts).ok()?.filter_map(Result::ok) {
        let wave = dir.file_name().to_string_lossy().into_owned();
        if !valid_wave(&wave) || !dir.path().is_dir() {
            continue;
        }
        for f in fs::read_dir(dir.path()).into_iter().flatten().filter_map(Result::ok) {
            let name = f.file_name().to_string_lossy().into_owned();
            let Some(n) = name.strip_prefix(&prefix).and_then(|r| r.strip_suffix(".md")) else { continue };
            let Some(touch) = n.parse::<u32>().ok().filter(|_| n.chars().all(|c| c.is_ascii_digit())) else { continue };
            let Ok(modified) = f.metadata().and_then(|m| m.modified()) else { continue };
            found.push((modified, touch, wave.clone(), f.path()));
        }
    }
    found.sort();
    while let Some((_, touch, wave, path)) = found.pop() {
        if let Some(text) = read_small(&path) {
            return Some(Draft { wave, touch, text });
        }
    }
    None
}

/// The PATH the scripts run with: pnpm 10's folder first, then the usual tool folders.
#[must_use]
pub fn script_path(home: &Path, dirs: &[PathBuf]) -> std::ffi::OsString {
    let mut all = vec![home.join(PNPM10)];
    all.extend(dirs.iter().cloned());
    crate::driver::run_path(&all)
}

/// The first `pnpm` along a PATH (on Windows `pnpm.exe`, then `pnpm.cmd`; never the Unix script beside them).
#[must_use]
pub fn find_pnpm(path: &std::ffi::OsStr) -> Option<PathBuf> {
    let dirs: Vec<PathBuf> = std::env::split_paths(path).collect();
    crate::driver::find_binary("pnpm", &dirs)
}

/// A finished script: its exit status and what it printed.
struct Ran {
    ok: bool,
    stdout: String,
    stderr: String,
}

/// The home folder and the hogwarts checkout, which must hold `scripts/funnel/<script>.ts`.
fn checkout(script: &str) -> Result<(PathBuf, PathBuf), SalesError> {
    let home = dirs::home_dir().ok_or_else(|| SalesError::Run("could not find the home folder".to_owned()))?;
    let hogwarts = hogwarts_dir(&home);
    if !hogwarts.join(format!("scripts/funnel/{script}.ts")).is_file() {
        return Err(SalesError::Run("the hogwarts checkout was not found (HOGWARTS_DIR)".to_owned()));
    }
    Ok((home, hogwarts))
}

/// Runs `pnpm <args>` (built by `approve_args`, `log_args` or `render_args`) in the checkout with no shell.
async fn run_pnpm(home: &Path, hogwarts: &Path, args: Vec<String>, timeout: Duration) -> Result<Ran, SalesError> {
    let path = script_path(home, &crate::driver::search_dirs());
    let pnpm = find_pnpm(&path).ok_or_else(|| SalesError::Run("pnpm was not found on this computer".to_owned()))?;
    let dirs: Vec<PathBuf> = std::env::split_paths(&path).collect();
    let (program, lead) = crate::driver::command_for_in(&pnpm, &dirs);
    let out = tokio::time::timeout(
        timeout,
        crate::quiet::hidden(Command::new(program))
            .args(lead)
            .args(args)
            .current_dir(hogwarts)
            .env("PATH", path)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| SalesError::Run(format!("timed out after {} s", timeout.as_secs())))?
    .map_err(|e| SalesError::Run(format!("could not run: {e}")))?;
    Ok(Ran { ok: out.status.success(), stdout: String::from_utf8_lossy(&out.stdout).into_owned(), stderr: String::from_utf8_lossy(&out.stderr).into_owned() })
}

/// The line that says why a run failed: the last non-empty line of stderr, else of stdout.
fn failure_line(ran: &Ran) -> String {
    let line = ran.stderr.lines().rev().chain(ran.stdout.lines().rev()).find(|l| !l.trim().is_empty()).unwrap_or("no output");
    tail(line, 300)
}

/// A failed parse of a failed run that printed no JSON at all reads as the run's own failure line.
fn or_failure<T>(parsed: Result<T, SalesError>, ran: &Ran) -> Result<T, SalesError> {
    match parsed {
        Err(_) if !ran.ok && last_json_line(&ran.stdout).is_none() => Err(SalesError::Run(failure_line(ran))),
        other => other,
    }
}

/// Whether this computer has no sales files of its own, so kun answers instead.
fn remote() -> bool {
    dirs::home_dir().is_none_or(|h| remote::is_remote(&hogwarts_dir(&h)))
}

fn kun() -> Result<HttpApi, SalesError> {
    HttpApi::from_process().map_err(|e| SalesError::Run(remote::api_message(&e)))
}

/// The current profile's login.
fn login() -> Result<String, SalesError> {
    Ok(profile::current().map_err(|e| SalesError::Run(e.to_string()))?.profile.login)
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

/// `sales_state` — today, the wave proposals with their messages, and the funnel numbers.
#[tauri::command]
async fn sales_state() -> Result<SalesState, SalesError> {
    if remote() {
        return remote::state(&kun()?).await;
    }
    Ok(dirs::home_dir().map(|h| read_state(&h.join(".claude"), &hogwarts_dir(&h))).unwrap_or_default())
}

/// Who is signed in on this machine, and whether this is a teammate's laptop (the Mac that owns the files is not).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Me {
    pub login: String,
    pub teammate: bool,
}

/// `sales_me` — the profile's login and whether the sales files are kun's (a teammate), so "Mine" can default on for teammates.
#[tauri::command]
async fn sales_me() -> Result<Me, SalesError> {
    Ok(Me { login: login()?, teammate: remote() })
}

/// `sales_names` — the names (and stages) of the given companies, read from Twenty now; nothing is stored.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_names(ids: Vec<String>) -> Result<Vec<Company>, SalesError> {
    if remote() {
        return remote::names(&kun()?, &ids).await;
    }
    let mut out = Vec::new();
    for filter in ids_filters(&ids) {
        out.extend(companies_where(&filter).await?);
    }
    Ok(out)
}

/// The open companies (not cold, not lost) with their stage, read from Twenty now. The command below and the intent
/// engine's school options both call it.
pub(crate) async fn open_companies() -> Result<Vec<Company>, SalesError> {
    if remote() {
        return remote::pipeline(&kun()?).await;
    }
    Ok(companies_where(OPEN_FILTER).await?.into_iter().filter(|c| is_open_stage(&c.stage)).collect())
}

/// `sales_pipeline` — the open companies (not cold, not lost) with their stage, read from Twenty now.
#[tauri::command]
async fn sales_pipeline() -> Result<Vec<Company>, SalesError> {
    open_companies().await
}

/// `sales_open_whatsapp` — renders the school's next wave message, finds the phone in Twenty at this click and opens
/// `wa.me/<digits>` (with `?text=` when the wave is approved for it). The number is not returned or kept; sending stays the person's act.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_open_whatsapp(company_id: String) -> Result<Opened, SalesError> {
    if !valid_company_id(&company_id) {
        return Err(bad("not a company id"));
    }
    if remote() {
        // No wave text without the Mac's files: the phone comes from kun and the chat opens bare.
        let url = remote::whatsapp_url(&remote::phone(&kun()?, &company_id).await?)?;
        crate::brain::providers::open_url(&url).map_err(SalesError::Run)?;
        return Ok(Opened { with_text: false, wave: None, touch: None, render_error: Some("the message text comes from the Mac; the chat opened empty".to_owned()) });
    }
    // A render that fails must not stop a warm school's chat from opening: the chat opens bare and says why.
    let (rendered, render_error) = match render_for(&company_id).await {
        Ok(r) => (r, None),
        Err(e) => (Rendered::default(), Some(e.to_string())),
    };
    let text = rendered.text.as_deref().filter(|t| t.chars().count() <= MAX_TEXT);
    let too_long = rendered.text.is_some() && text.is_none();
    let phone = twenty_get(&client()?, &twenty_key()?, &format!("companies/{company_id}")).await?;
    let url = wa_url_text(&phone_digits(&phone), text).ok_or_else(|| bad("this school has no phone in the CRM"))?;
    crate::brain::providers::open_url(&url).map_err(SalesError::Run)?;
    Ok(Opened {
        with_text: text.is_some(),
        wave: rendered.wave.filter(|_| text.is_some()),
        touch: rendered.touch.filter(|_| text.is_some()),
        render_error: render_error.or_else(|| too_long.then(|| "the message is too long to put in a link; copy it from the draft".to_owned())),
    })
}

async fn render_for(company_id: &str) -> Result<Rendered, SalesError> {
    let (home, hogwarts) = checkout("render")?;
    let args = render_args(&hogwarts, company_id)?;
    let ran = run_pnpm(&home, &hogwarts, args, SCRIPT_TIMEOUT).await?;
    or_failure(parse_render(&ran.stdout), &ran)
}

/// `sales_render` — what the approved wave would send this school (its text and touch), or "not approved".
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_render(company_id: String) -> Result<Rendered, SalesError> {
    if remote() {
        return Err(SalesError::Run("the message text is rendered on the Mac".to_owned()));
    }
    render_for(&company_id).await
}

/// `sales_log` — records one touch (`sent`, `replied`, `paid` or `note`) as this machine's login by running the hogwarts script.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_log(company_id: String, kind: String, note: Option<String>, wave: Option<String>, touch: Option<u32>) -> Result<Logged, SalesError> {
    if remote() {
        return remote::log(&kun()?, &company_id, &kind, note.as_deref(), touch).await;
    }
    let (home, hogwarts) = checkout("log")?;
    let args = log_args(&hogwarts, &company_id, &kind, &login()?, note.as_deref(), wave.as_deref(), touch)?;
    let ran = run_pnpm(&home, &hogwarts, args, SCRIPT_TIMEOUT).await?;
    or_failure(parse_log(&ran.stdout), &ran)
}

/// `sales_draft` — the newest saved draft for a school, read-only; none when there is none.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn sales_draft(company_id: String) -> Result<Option<Draft>, SalesError> {
    if !valid_company_id(&company_id) {
        return Err(bad("not a company id"));
    }
    if remote() {
        return Ok(None);
    }
    let home = dirs::home_dir().ok_or_else(|| SalesError::Run("could not find the home folder".to_owned()))?;
    Ok(newest_draft(&hogwarts_dir(&home).join("scripts/crm/.data/drafts"), &company_id))
}

/// `sales_approve` — approves a wave as this machine's login by running the hogwarts script; resolves with what it printed.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_approve(wave: String) -> Result<Approved, SalesError> {
    if remote() {
        return remote::approve(&kun()?, &wave).await;
    }
    let (home, hogwarts) = checkout("next-wave")?;
    let args = approve_args(&hogwarts, &wave, &login()?)?;
    let ran = run_pnpm(&home, &hogwarts, args, APPROVE_TIMEOUT).await?;
    if ran.ok {
        return Ok(Approved { stdout: tail(&ran.stdout, 2000) });
    }
    Err(SalesError::Run(failure_line(&ran)))
}

/// `sales_funding` — the Funding & Programs board: Twenty's programs merged with the newest wave (this Mac holds the
/// Databayt key), or kun's answer for the same shape on a teammate's machine.
#[tauri::command]
async fn sales_funding() -> Result<funding::FundingState, SalesError> {
    if funding::has_key() {
        return funding::local_state().await;
    }
    remote::funding(&kun()?).await
}

/// `sales_funding_status` — moves one program to PREPARING, SUBMITTED, INTERVIEW, ACCEPTED, REJECTED or CLAIMED.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_funding_status(id: String, status: String, note: Option<String>) -> Result<(), SalesError> {
    funding::check_change(&id, &status, note.as_deref())?;
    if funding::has_key() {
        return funding::local_set_status(&id, &status, note.as_deref()).await;
    }
    remote::funding_status(&kun()?, &id, &status, note.as_deref()).await
}

/// `sales_open_url` — opens a program's web link in the system browser; nothing else is opened.
/// Async so the process it spawns never runs on the main thread.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn sales_open_url(url: String) -> Result<(), SalesError> {
    funding::check_open_url(&url)?;
    crate::brain::providers::open_url(&url).map_err(SalesError::Run)
}

// --- the CRM board and the team's jobs: kun's routes on every machine, the owner's Mac included ---

/// `sales_crm_list` — one board: the sub's stages and records (at most 50), or with `q` a search of the name over every stage.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_crm_list(repo: String, sub: String, q: Option<String>) -> Result<crm::CrmList, SalesError> {
    remote::crm_list(&kun()?, &repo, &sub, q.as_deref()).await
}

/// `sales_crm_add` — a new record; a duplicate comes back as data with its matches and nothing is created.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_crm_add(repo: String, sub: String, name: String, phone: Option<String>, city: Option<String>, confirm: bool) -> Result<crm::CrmAdded, SalesError> {
    remote::crm_add(&kun()?, &repo, &sub, &name, phone.as_deref(), city.as_deref(), confirm).await
}

/// `sales_crm_update` — one change to a record (`stage`, `owner_id` or `phone`, exactly one). A guarded stage answers `confirm`
/// with its why until it is sent again with `confirm: true`; a hogwarts PAID answers `use_paid`. Both are answers, not errors.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_crm_update(repo: String, sub: String, id: String, stage: Option<String>, owner_id: Option<String>, phone: Option<String>, confirm: Option<bool>) -> Result<crm::CrmChanged, SalesError> {
    let change = crm::Change::of(stage.as_deref(), owner_id.as_deref(), phone.as_deref())?;
    remote::crm_update(&kun()?, &repo, &sub, &id, &change, confirm.unwrap_or(false)).await
}

/// `sales_crm_note` — a note on a record.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_crm_note(repo: String, sub: String, id: String, note: String) -> Result<(), SalesError> {
    remote::crm_note(&kun()?, &repo, &sub, &id, &note).await
}

/// `sales_crm_whatsapp` — reads the phone at this click and opens `wa.me/<digits>`; nothing of the number is returned.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_crm_whatsapp(repo: String, sub: String, id: String) -> Result<(), SalesError> {
    let url = remote::whatsapp_url(&remote::crm_phone(&kun()?, &repo, &sub, &id).await?)?;
    crate::brain::providers::open_url(&url).map_err(SalesError::Run)
}

/// `sales_jobs_list` — the team's jobs as the Mac last pushed them, with the requests still waiting for it.
#[tauri::command]
async fn sales_jobs_list() -> Result<crm::TeamJobs, SalesError> {
    remote::team_jobs(&kun()?).await
}

/// `sales_jobs_ask` — asks the Mac to `run`, `pause` or `resume` a job; a job that wants a yes answers `confirm` with its why.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_jobs_ask(key: String, verb: String, confirm: Option<bool>) -> Result<crm::CrmChanged, SalesError> {
    remote::team_job_ask(&kun()?, &key, &verb, confirm.unwrap_or(false)).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("sales").invoke_handler(tauri::generate_handler![sales_state, sales_me, sales_names, sales_pipeline, sales_open_whatsapp, sales_render, sales_log, sales_draft, sales_approve, sales_funding, sales_funding_status, sales_open_url, sales_crm_list, sales_crm_add, sales_crm_update, sales_crm_note, sales_crm_whatsapp, sales_jobs_list, sales_jobs_ask]).build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
