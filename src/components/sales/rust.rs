//! sales — the Sales department's screen: what the sales loop writes, and its few hands.
//!
//! Reads (all local files, a missing or broken one is an empty answer, never a panic):
//! `~/.claude/state/sales/today.json`, the newest `<hogwarts>/scripts/crm/.data/waves/*.proposal.json`,
//! `<hogwarts>/scripts/crm/.data/sales-metrics.json` and `<hogwarts>/scripts/funnel/templates/variants.json`.
//! `<hogwarts>` is `$HOGWARTS_DIR` or `~/hogwarts`.
//!
//! Twenty (the CRM, `https://crm-api.databayt.org`) is read live: school names and the pipeline at render time, a phone only at
//! the click of "Open `WhatsApp`". The key (`TWENTY_API_KEY`) comes from the profile's secrets (or the environment) and stays in Rust;
//! no name, phone or key is logged, stored or returned beyond the one answer asked for.
//!
//! The one command that acts runs `pnpm --dir <hogwarts> exec tsx scripts/funnel/next-wave.ts --approve <wave> --by <login>`
//! with no shell, every argument one vector entry, the wave id checked against a strict pattern first.

use std::{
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

use crate::profile::{self, OsStore};

const DEFAULT_TWENTY: &str = "https://crm-api.databayt.org";
const KEY_NAME: &str = "TWENTY_API_KEY";
const APPROVE_TIMEOUT: Duration = Duration::from_mins(2);
const HTTP_TIMEOUT: Duration = Duration::from_secs(20);
/// The most pages of 200 companies one read follows.
const MAX_PAGES: usize = 40;
/// The biggest state file the app reads, in bytes.
const MAX_FILE_BYTES: u64 = 8 * 1024 * 1024;
/// The kinds a row of today can be.
pub const KINDS: [&str; 4] = ["reply", "stall", "payment", "warm"];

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
        .map(|r| WaveRow { company_id: text_of(r, "companyId"), lane: text_of(r, "lane"), segment: text_of(r, "segment"), variant_id: text_of(r, "variantId") })
        .collect();
    let approved = v.get("approved").filter(|a| a.is_object()).and_then(|a| {
        let by = text_of(a, "by");
        (!by.is_empty()).then(|| Approval { by, at: text_of(a, "at") })
    });
    Some(Wave { wave, created_at: opt_text(&v, "createdAt"), lane: text_of(&v, "lane"), size: u32::try_from(rows.len()).unwrap_or(u32::MAX).max(count(&v, "size")), rows, approved, previews: Vec::new() })
}

/// The bodies of the given variant ids from `variants.json` (a body is a string or a list of lines).
#[must_use]
pub fn parse_previews(text: &str, ids: &[String]) -> Vec<Preview> {
    let Some(v) = parse_json(text) else { return Vec::new() };
    list(&v, "variants")
        .iter()
        .filter(|x| ids.contains(&text_of(x, "id")))
        .map(|x| Preview {
            variant_id: text_of(x, "id"),
            lane: text_of(x, "lane"),
            lang: text_of(x, "lang"),
            body: match x.get("body") {
                Some(Value::Array(lines)) => lines.iter().filter_map(Value::as_str).collect::<Vec<_>>().join("\n"),
                Some(Value::String(s)) => s.clone(),
                _ => String::new(),
            },
        })
        .collect()
}

/// The newest proposal in `waves/`: by `createdAt`, then by file name (so an undated one still orders).
fn newest_proposal(dir: &Path) -> Option<Wave> {
    let mut found: Vec<(String, String, Wave)> = fs::read_dir(dir)
        .ok()?
        .filter_map(Result::ok)
        .filter(|e| e.file_name().to_string_lossy().ends_with(".proposal.json"))
        .filter_map(|e| {
            let wave = parse_wave(&read_small(&e.path())?)?;
            Some((wave.created_at.clone().unwrap_or_default(), e.file_name().to_string_lossy().into_owned(), wave))
        })
        .collect();
    found.sort_by(|a, b| (&a.0, &a.1).cmp(&(&b.0, &b.1)));
    found.pop().map(|(_, _, w)| w)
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
}

fn conv_of(v: &Value) -> Option<Conv> {
    let c = v.get("conv").filter(|c| c.is_object())?;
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
    pub wave: Option<Wave>,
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
    let wave = newest_proposal(&data.join("waves")).map(|mut w| {
        let mut ids: Vec<String> = w.rows.iter().map(|r| r.variant_id.clone()).collect();
        ids.sort();
        ids.dedup();
        w.previews = read_small(&hogwarts.join("scripts/funnel/templates/variants.json")).map(|t| parse_previews(&t, &ids)).unwrap_or_default();
        w
    });
    SalesState { today, wave, metrics }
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
        .map(|c| Company { id: text_of(c, "id"), name: text_of(c, "name"), stage: text_of(c, "stage").to_ascii_uppercase() })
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

/// The `https://wa.me/<digits>` address; none for fewer than 7 or more than 15 digits (the E.164 range).
#[must_use]
pub fn wa_url(digits: &str) -> Option<String> {
    (digits.len() >= 7 && digits.len() <= 15 && digits.chars().all(|c| c.is_ascii_digit())).then(|| format!("https://wa.me/{digits}"))
}

fn twenty_base() -> String {
    std::env::var("TWENTY_API_URL").ok().map(|u| u.trim().trim_end_matches('/').to_owned()).filter(|u| u.starts_with("https://")).unwrap_or_else(|| DEFAULT_TWENTY.to_owned())
}

/// The Twenty key: the profile's secret first, then the environment. Never leaves Rust.
fn twenty_key() -> Result<String, SalesError> {
    let from_profile = profile::current().ok().and_then(|r| profile::read_secret(&OsStore, &r, KEY_NAME).ok().flatten());
    from_profile
        .or_else(|| std::env::var(KEY_NAME).ok())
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

async fn all_companies() -> Result<Vec<Company>, SalesError> {
    let (key, http) = (twenty_key()?, client()?);
    let mut out = Vec::new();
    let mut cursor: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let mut path = "companies?limit=200&depth=0".to_owned();
        if let Some(c) = &cursor {
            // Cursors are opaque (base64): encode what is not unreserved.
            path.push_str("&starting_after=");
            path.extend(c.bytes().map(|b| if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') { (b as char).to_string() } else { format!("%{b:02X}") }));
        }
        let (rows, next) = parse_companies(&twenty_get(&http, &key, &path).await?);
        out.extend(rows);
        match next {
            Some(n) => cursor = Some(n),
            None => break,
        }
    }
    Ok(out)
}

// ---------------------------------------------------------------------------------------------
// Approving a wave: no shell, GUI-safe PATH
// ---------------------------------------------------------------------------------------------

/// The argument vector after `pnpm`: `--dir <hogwarts> exec tsx scripts/funnel/next-wave.ts --approve <wave> --by <login>`.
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
    Ok(["--dir", &hogwarts.display().to_string(), "exec", "tsx", "scripts/funnel/next-wave.ts", "--approve", wave, "--by", login].map(str::to_owned).to_vec())
}

/// What an approval printed: its exit was zero, or `sales_approve` would have failed.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct Approved {
    pub stdout: String,
}

/// The last `max` characters of a run's output (the end is where the answer is).
#[must_use]
pub fn tail(text: &str, max: usize) -> String {
    let t = text.trim();
    let n = t.chars().count();
    if n <= max { t.to_owned() } else { t.chars().skip(n - max).collect() }
}

fn pnpm() -> Result<PathBuf, SalesError> {
    crate::driver::search_dirs().iter().map(|d| d.join("pnpm")).find(|p| p.is_file()).ok_or_else(|| SalesError::Run("pnpm was not found on this computer".to_owned()))
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

/// `sales_state` — today, the newest wave proposal with its message, and the funnel numbers.
#[tauri::command]
fn sales_state() -> SalesState {
    dirs::home_dir().map(|h| read_state(&h.join(".claude"), &hogwarts_dir(&h))).unwrap_or_default()
}

/// `sales_names` — the names (and stages) of the given companies, read from Twenty now; nothing is stored.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_names(ids: Vec<String>) -> Result<Vec<Company>, SalesError> {
    let ids: Vec<String> = ids.into_iter().filter(|i| valid_company_id(i)).collect();
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    Ok(all_companies().await?.into_iter().filter(|c| ids.contains(&c.id)).collect())
}

/// `sales_pipeline` — the open companies (not cold, not lost) with their stage, read from Twenty now.
#[tauri::command]
async fn sales_pipeline() -> Result<Vec<Company>, SalesError> {
    Ok(all_companies().await?.into_iter().filter(|c| is_open_stage(&c.stage)).collect())
}

/// `sales_open_whatsapp` — finds the company's phone in Twenty at this click and opens `wa.me/<digits>`. The number is not returned or kept.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_open_whatsapp(company_id: String) -> Result<(), SalesError> {
    if !valid_company_id(&company_id) {
        return Err(bad("not a company id"));
    }
    let text = twenty_get(&client()?, &twenty_key()?, &format!("companies/{company_id}")).await?;
    let url = wa_url(&phone_digits(&text)).ok_or_else(|| bad("this school has no phone in the CRM"))?;
    crate::brain::providers::open_url(&url).map_err(SalesError::Run)
}

/// `sales_approve` — approves a wave as this machine's login by running the hogwarts script; resolves with what it printed.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_approve(wave: String) -> Result<Approved, SalesError> {
    let home = dirs::home_dir().ok_or_else(|| SalesError::Run("could not find the home folder".to_owned()))?;
    let hogwarts = hogwarts_dir(&home);
    if !hogwarts.join("scripts/funnel/next-wave.ts").is_file() {
        return Err(SalesError::Run("the hogwarts checkout was not found (HOGWARTS_DIR)".to_owned()));
    }
    let login = profile::current().map_err(|e| SalesError::Run(e.to_string()))?.profile.login;
    let args = approve_args(&hogwarts, &wave, &login)?;
    let dirs = crate::driver::search_dirs();
    let out = tokio::time::timeout(
        APPROVE_TIMEOUT,
        Command::new(pnpm()?)
            .args(args)
            .current_dir(&hogwarts)
            .env("PATH", crate::driver::run_path(&dirs))
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| SalesError::Run(format!("timed out after {} s", APPROVE_TIMEOUT.as_secs())))?
    .map_err(|e| SalesError::Run(format!("could not run: {e}")))?;
    let stdout = String::from_utf8_lossy(&out.stdout);
    if out.status.success() {
        return Ok(Approved { stdout: tail(&stdout, 2000) });
    }
    let stderr = String::from_utf8_lossy(&out.stderr);
    let line = stderr.lines().rev().chain(stdout.lines().rev()).find(|l| !l.trim().is_empty()).unwrap_or("no output");
    Err(SalesError::Run(tail(line, 300)))
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("sales").invoke_handler(tauri::generate_handler![sales_state, sales_names, sales_pipeline, sales_open_whatsapp, sales_approve]).build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
