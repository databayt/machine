//! The report service's JSON, read and written. Pure: no I/O. The service is private and trusted, but a stranger's words are in
//! it, so every id is checked before it reaches a URL and every text is cut before it is sent back.

use serde::Deserialize;
use serde_json::{Value, json};

/// One report of the judge's queue (`GET /v1/queue`), or the head of `GET /v1/reports/:ref`.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Remote {
    #[serde(rename = "ref")]
    pub ref_id: String,
    pub app: String,
    /// `databayt/<repo>` as the service writes it.
    pub repo: String,
    pub issue: Option<u32>,
    pub url: Option<String>,
    pub tenant: Option<String>,
    pub title: String,
    pub kind: String,
    pub proof: String,
    pub priority: String,
    pub reporters: u32,
    pub status: String,
    pub role: Option<String>,
    pub team: bool,
    pub anonymous: bool,
    pub gibberish: bool,
    pub description: String,
    pub page: Option<String>,
    pub evidence: u32,
    pub verdict: Option<String>,
    pub decided_by: Option<String>,
    pub decision: Option<Value>,
    pub created_at: Option<String>,
    /// Unix seconds (a number today; read tolerantly).
    pub updated_at: Value,
}

impl Remote {
    /// `hogwarts` for `databayt/hogwarts`.
    #[must_use]
    pub fn repo_name(&self) -> &str {
        self.repo.rsplit('/').next().unwrap_or_default()
    }

    #[must_use]
    pub fn updated(&self) -> u64 {
        self.updated_at.as_u64().unwrap_or(0)
    }

    /// Not decided yet and not closed: the judge's to look at.
    #[must_use]
    pub fn waiting(&self) -> bool {
        self.verdict.is_none() && matches!(self.status.as_str(), "pending" | "open")
    }

    /// `(en, ar)` of the stored decision.
    #[must_use]
    pub fn reasons(&self) -> (String, String) {
        let get = |k: &str| self.decision.as_ref().and_then(|d| d.get(k)).and_then(Value::as_str).unwrap_or_default().to_owned();
        (get("reasonEn"), get("reasonAr"))
    }

    #[must_use]
    pub fn confidence(&self) -> Option<u8> {
        self.decision.as_ref()?.get("confidence")?.as_u64().and_then(|c| u8::try_from(c).ok())
    }
}

/// The reports in a queue answer.
///
/// # Errors
/// When the text is not the queue's JSON.
pub fn parse_queue(text: &str) -> Result<Vec<Remote>, String> {
    #[derive(Deserialize)]
    struct Queue {
        #[serde(default)]
        reports: Vec<Remote>,
    }
    let q: Queue = serde_json::from_str(text).map_err(|e| format!("the report service answered something unexpected: {e}"))?;
    Ok(q.reports.into_iter().filter(|r| valid_ref(&r.ref_id)).collect())
}

/// `rp` and ten lowercase letters or digits.
#[must_use]
pub fn valid_ref(s: &str) -> bool {
    s.len() == 12 && s.starts_with("rp") && s[2..].chars().all(|c| c.is_ascii_digit() || c.is_ascii_lowercase())
}

/// The service's address: https, or http to this computer (a test service).
#[must_use]
pub fn valid_base(url: &str) -> bool {
    let Some((scheme, rest)) = url.split_once("://") else { return false };
    let authority = rest.split('/').next().unwrap_or_default();
    if authority.is_empty() || authority.contains('@') {
        return false;
    }
    let host = authority.split(':').next().unwrap_or_default();
    match scheme {
        "https" => !host.is_empty(),
        "http" => host == "localhost" || host == "127.0.0.1",
        _ => false,
    }
}

/// `P0` first.
#[must_use]
pub fn priority_rank(p: &str) -> u8 {
    match p {
        "P0" => 0,
        "P1" => 1,
        "P2" => 2,
        "P3" => 3,
        _ => 4,
    }
}

/// Highest priority first, then the oldest.
pub fn sort_waiting(v: &mut [Remote]) {
    v.sort_by(|a, b| priority_rank(&a.priority).cmp(&priority_rank(&b.priority)).then_with(|| a.created_at.cmp(&b.created_at)).then_with(|| a.ref_id.cmp(&b.ref_id)));
}

const KINDS: [&str; 7] = ["bug", "support", "feature", "question", "spam", "destructive", "unclear"];
const REASON_MAX: usize = 500;

/// What a decision says.
#[derive(Debug, Clone, Copy)]
pub struct Decision<'a> {
    pub verdict: &'a str,
    pub by: &'a str,
    pub kind: Option<&'a str>,
    pub confidence: Option<u8>,
    pub reason_en: &'a str,
    pub reason_ar: &'a str,
}

fn cut(s: &str) -> String {
    s.chars().take(REASON_MAX).collect()
}

/// The body of `POST /v1/reports/:ref/decision`, or why it would be refused (so it is never sent).
///
/// # Errors
/// A verdict or a login the service would not take.
pub fn decision_body(d: &Decision) -> Result<Value, String> {
    if !["reject", "support", "take", "hold", "undo"].contains(&d.verdict) {
        return Err(format!("`{}` is not a verdict", d.verdict));
    }
    if !(1..=39).contains(&d.by.len()) || !d.by.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("the decider is not a login".into());
    }
    let mut body = json!({ "verdict": d.verdict, "by": d.by });
    if let Some(k) = d.kind.filter(|k| KINDS.contains(k)) {
        body["kind"] = json!(k);
    }
    if let Some(c) = d.confidence {
        body["confidence"] = json!(c.min(10));
    }
    if !d.reason_en.trim().is_empty() {
        body["reasonEn"] = json!(cut(d.reason_en.trim()));
    }
    if !d.reason_ar.trim().is_empty() {
        body["reasonAr"] = json!(cut(d.reason_ar.trim()));
    }
    Ok(body)
}

/// The extension and the kind of a file the service may hand over; anything else (an SVG runs script) is not opened.
#[must_use]
pub fn evidence_type(content_type: &str) -> Option<(&'static str, &'static str)> {
    let t = content_type.split(';').next().unwrap_or_default().trim().to_ascii_lowercase();
    Some(match t.as_str() {
        "image/png" => ("png", "image"),
        "image/jpeg" => ("jpg", "image"),
        "image/webp" => ("webp", "image"),
        "image/gif" => ("gif", "image"),
        "audio/mpeg" => ("mp3", "audio"),
        "audio/mp4" | "audio/x-m4a" => ("m4a", "audio"),
        "audio/webm" => ("weba", "audio"),
        "audio/ogg" => ("ogg", "audio"),
        "audio/wav" | "audio/x-wav" => ("wav", "audio"),
        "video/mp4" => ("mp4", "video"),
        "video/webm" => ("webm", "video"),
        "video/quicktime" => ("mov", "video"),
        _ => return None,
    })
}

/// The kind of a file by its name (the queue lists names, not types): image, audio, video or file.
#[must_use]
pub fn kind_of_name(name: &str) -> &'static str {
    match name.rsplit('.').next().map(str::to_ascii_lowercase).as_deref() {
        Some("png" | "jpg" | "jpeg" | "webp" | "gif") => "image",
        Some("mp3" | "m4a" | "weba" | "ogg" | "wav") => "audio",
        Some("mp4" | "webm" | "mov") => "video",
        _ => "file",
    }
}

/// What `GET /v1/loop` answers, before the pieces are read: the shared config, the shared pause and the work of every machine.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct LoopRaw {
    pub config: Option<Value>,
    pub paused: Option<Value>,
    pub work: Vec<Value>,
}

/// # Errors
/// When the text is not the loop's JSON.
pub fn parse_loop(text: &str) -> Result<LoopRaw, String> {
    serde_json::from_str(text).map_err(|e| format!("the report service answered something unexpected: {e}"))
}

/// A login as the service takes it: letters, digits and hyphens, 1 to 39.
#[must_use]
pub fn valid_by(s: &str) -> bool {
    (1..=39).contains(&s.len()) && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// `judge:<ref>` or `judge:<repo>#<n>`.
#[must_use]
pub fn valid_claim_key(k: &str) -> bool {
    k.starts_with("judge:") && k.len() <= 140 && k.chars().all(|c| c.is_ascii_alphanumeric() || ":._#-".contains(c))
}

/// How long a claim holds, in seconds.
pub const CLAIM_TTL: u64 = 600;

/// A time the service wrote: an ISO string, or unix seconds or milliseconds, as an ISO string.
#[must_use]
pub fn stamp_of(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.as_u64().map(|n| if n > 100_000_000_000 { n / 1000 } else { n }).map(crate::network::iso_from_unix).unwrap_or_default(),
        _ => String::new(),
    }
}

/// The shared pause, from the loop's `paused` value (`null` is not paused). A pause with no name is read as `kun`.
#[must_use]
pub fn pause_of(v: &Value) -> Option<super::state::Pause> {
    let o = v.as_object()?;
    let text = |k: &str| o.get(k).and_then(Value::as_str).unwrap_or_default().to_owned();
    let by = text("by");
    Some(super::state::Pause { by: if by.is_empty() { "kun".into() } else { by }, why: text("why"), at: o.get("at").map(stamp_of).unwrap_or_default() })
}
