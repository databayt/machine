//! sales — the CRM board and the team's jobs, as data. kun holds the one implementation of the rules (which stages a sub
//! shows, which move needs a yes, how a duplicate is found); this file only checks what the app sends and reads what kun
//! answers: every list is lenient (a missing or odd field is empty, never a panic) and no phone or email is ever a field here.
//! The calls themselves are in `remote.rs`, so the owner's Mac and a teammate's laptop run the same code.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::{SalesError, bad, list, opt_text, parse_json, text_of, valid_company_id, MAX_NOTE};

/// The products a CRM board can show (the caller also needs the repo in its profile; kun checks that).
pub const REPOS: [&str; 3] = ["hogwarts", "mkan", "kun"];
/// The subs of Sales: Leads, Deals, Payments.
pub const SUBS: [&str; 3] = ["leads", "deals", "payments"];
/// What a person may ask of a team job.
pub const VERBS: [&str; 3] = ["run", "pause", "resume"];

const MAX_NAME: usize = 120;
const MAX_CITY: usize = 60;
const MAX_QUERY: usize = 80;
const MAX_KEY: usize = 80;
const MAX_STAGE: usize = 32;
const PHONE_DIGITS: std::ops::RangeInclusive<usize> = 8..=15;
const MAX_PHONE: usize = 32;

fn plain(s: &str) -> bool {
    !s.chars().any(char::is_control)
}

/// # Errors
/// When the repo or the sub is not one of the known names.
pub fn check_scope(repo: &str, sub: &str) -> Result<(), SalesError> {
    if !REPOS.contains(&repo) {
        return Err(bad("not a product"));
    }
    if !SUBS.contains(&sub) {
        return Err(bad("not a sales area"));
    }
    Ok(())
}

/// # Errors
/// When the id is not a record id (a UUID).
pub fn check_id(id: &str) -> Result<(), SalesError> {
    if valid_company_id(id) { Ok(()) } else { Err(bad("not a record id")) }
}

/// A search text: trimmed, at most [`MAX_QUERY`] characters, no control characters; none is the empty search.
///
/// # Errors
/// When it is too long or holds a control character.
pub fn clean_query(q: Option<&str>) -> Result<String, SalesError> {
    let q = q.map_or("", str::trim);
    if q.chars().count() > MAX_QUERY || !plain(q) {
        return Err(bad("that search is not acceptable"));
    }
    Ok(q.to_owned())
}

/// A name for a new record.
///
/// # Errors
/// When it is blank, too long or holds a control character.
pub fn clean_name(name: &str) -> Result<String, SalesError> {
    let n = name.trim();
    if n.is_empty() || n.chars().count() > MAX_NAME || !plain(n) {
        return Err(bad("the name is blank or too long"));
    }
    Ok(n.to_owned())
}

/// A city, optional: blank is none.
///
/// # Errors
/// When it is too long or holds a control character.
pub fn clean_city(city: Option<&str>) -> Result<Option<String>, SalesError> {
    let c = city.map_or("", str::trim);
    if c.chars().count() > MAX_CITY || !plain(c) {
        return Err(bad("the city is too long"));
    }
    Ok((!c.is_empty()).then(|| c.to_owned()))
}

/// A phone as typed, optional: blank is none. kun takes international numbers only (`+249…` or `00249…`; a local `09…` is a 400),
/// so it is checked here and sent as `+<digits>`: 8 to 15 digits, the first not 0. The error never repeats the number.
///
/// # Errors
/// When it is not an international phone number.
pub fn clean_phone(phone: Option<&str>) -> Result<Option<String>, SalesError> {
    let p = phone.map_or("", str::trim);
    if p.is_empty() {
        return Ok(None);
    }
    let shape = p.len() <= MAX_PHONE && p.chars().enumerate().all(|(i, c)| c.is_ascii_digit() || matches!(c, ' ' | '-' | '.' | '(' | ')') || (c == '+' && i == 0));
    let digits: String = p.chars().filter(char::is_ascii_digit).collect();
    let national = if p.starts_with('+') { Some(digits.as_str()) } else { digits.strip_prefix("00") };
    match national {
        Some(n) if shape && PHONE_DIGITS.contains(&n.len()) && !n.starts_with('0') => Ok(Some(format!("+{n}"))),
        _ => Err(bad("use an international number, like +249…")),
    }
}

/// A stage id as the CRM writes it: capitals and underscores.
///
/// # Errors
/// When it is not shaped like one.
pub fn check_stage(stage: &str) -> Result<(), SalesError> {
    if !stage.is_empty() && stage.len() <= MAX_STAGE && stage.chars().all(|c| c.is_ascii_uppercase() || c == '_') {
        Ok(())
    } else {
        Err(bad("not a stage"))
    }
}

/// A note on a record: trimmed, not blank, at most [`MAX_NOTE`] characters.
///
/// # Errors
/// When it is blank or too long.
pub fn clean_note(note: &str) -> Result<String, SalesError> {
    let n = note.trim();
    if n.is_empty() || n.chars().count() > MAX_NOTE {
        return Err(bad("the note is blank or too long (500 characters at most)"));
    }
    Ok(n.to_owned())
}

/// A job key: letters, digits and `- _ . :` (`hermes:hogwarts-crm-activity`), at most [`MAX_KEY`] characters.
#[must_use]
pub fn valid_job_key(key: &str) -> bool {
    !key.is_empty() && key.len() <= MAX_KEY && key.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':'))
}

/// The one thing a record update changes (kun takes one per call).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Change {
    Stage(String),
    Owner(String),
    Phone(String),
}

impl Change {
    /// Exactly one of the three, each checked.
    ///
    /// # Errors
    /// When none or more than one is given, or the one given is not acceptable.
    pub fn of(stage: Option<&str>, owner_id: Option<&str>, phone: Option<&str>) -> Result<Self, SalesError> {
        match (stage, owner_id, phone) {
            (Some(s), None, None) => check_stage(s).map(|()| Self::Stage(s.to_owned())),
            (None, Some(o), None) => check_id(o).map(|()| Self::Owner(o.to_owned())),
            (None, None, Some(p)) => clean_phone(Some(p))?.map(Self::Phone).ok_or_else(|| bad("that is not a phone number")),
            _ => Err(bad("change one thing at a time")),
        }
    }

    /// The body field this change travels as.
    #[must_use]
    pub const fn field(&self) -> &'static str {
        match self {
            Self::Stage(_) => "stage",
            Self::Owner(_) => "ownerId",
            Self::Phone(_) => "phone",
        }
    }

    #[must_use]
    pub fn value(&self) -> &str {
        match self {
            Self::Stage(v) | Self::Owner(v) | Self::Phone(v) => v,
        }
    }
}

// ---------------------------------------------------------------------------------------------
// What kun answers
// ---------------------------------------------------------------------------------------------

/// A sentence in both languages (why a move asks for a yes).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct Why {
    pub en: String,
    pub ar: String,
}

fn why_of(v: &Value, key: &str) -> Option<Why> {
    let w = v.get(key).filter(|w| w.is_object())?;
    Some(Why { en: text_of(w, "en"), ar: text_of(w, "ar") })
}

/// One stage of the product's pipeline, in the server's order. `in_sub` says whether this sub shows it (the rest are only targets).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct CrmStage {
    pub id: String,
    pub in_sub: bool,
    /// Set when moving a record here needs a yes first (then it is sent again with `confirm`).
    pub why: Option<Why>,
}

/// A workspace member who can own a record.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct CrmMember {
    pub id: String,
    pub name: String,
}

/// One record as the board needs it: no phone, no email. `line` is one short non-contact detail (city, need, finding).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct CrmRecord {
    pub id: String,
    pub name: String,
    pub stage: String,
    pub owner_id: String,
    pub owner: String,
    pub line: String,
}

/// The board of one repo and sub.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct CrmList {
    pub can_add: bool,
    pub can_own: bool,
    pub stages: Vec<CrmStage>,
    pub members: Vec<CrmMember>,
    pub records: Vec<CrmRecord>,
    /// More records match than the 50 sent.
    pub more: bool,
}

fn flag(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn pair(v: &Value) -> Option<CrmMember> {
    let (id, name) = (text_of(v, "id"), text_of(v, "name"));
    (!id.is_empty()).then_some(CrmMember { id, name })
}

/// Reads `GET /crm`; a record whose id is not a UUID is dropped (nothing could act on it).
#[must_use]
pub fn parse_list(text: &str) -> CrmList {
    let Some(v) = parse_json(text) else { return CrmList::default() };
    CrmList {
        can_add: flag(&v, "canAdd"),
        can_own: flag(&v, "canOwn"),
        stages: list(&v, "stages")
            .iter()
            .filter_map(|s| opt_text(s, "id").map(|id| CrmStage { id, in_sub: flag(s, "inSub"), why: why_of(s, "why") }))
            .collect(),
        members: list(&v, "members").iter().filter_map(pair).collect(),
        records: list(&v, "records")
            .iter()
            .filter(|r| valid_company_id(&text_of(r, "id")))
            .map(|r| CrmRecord { id: text_of(r, "id"), name: text_of(r, "name"), stage: text_of(r, "stage"), owner_id: text_of(r, "ownerId"), owner: text_of(r, "owner"), line: text_of(r, "line") })
            .collect(),
        more: flag(&v, "more"),
    }
}

/// A record a new one would duplicate.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct CrmMatch {
    pub id: String,
    pub name: String,
    pub stage: String,
}

/// What an add answered: created (`ok`, with the id), or refused as `duplicate` with the matches. A refusal is data.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct CrmAdded {
    pub ok: bool,
    pub id: Option<String>,
    pub reason: Option<String>,
    pub matches: Vec<CrmMatch>,
}

/// Reads `POST /crm/add`.
#[must_use]
pub fn parse_added(text: &str) -> CrmAdded {
    let Some(v) = parse_json(text) else { return CrmAdded { reason: Some("unreadable".to_owned()), ..CrmAdded::default() } };
    let ok = flag(&v, "ok");
    CrmAdded {
        ok,
        id: opt_text(&v, "id").filter(|_| ok),
        reason: if ok { None } else { Some(opt_text(&v, "reason").unwrap_or_else(|| "refused".to_owned())) },
        matches: list(&v, "matches").iter().filter_map(|m| opt_text(m, "id").map(|id| CrmMatch { id, name: text_of(m, "name"), stage: text_of(m, "stage") })).collect(),
    }
}

/// What an update answered: done, or `confirm` (with why) or `use_paid`. A refusal is data.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct CrmChanged {
    pub ok: bool,
    pub reason: Option<String>,
    pub why: Option<Why>,
}

/// Reads `POST /crm/update` (and a job request, which answers the same way).
#[must_use]
pub fn parse_changed(text: &str) -> CrmChanged {
    let Some(v) = parse_json(text) else { return CrmChanged { ok: false, reason: Some("unreadable".to_owned()), why: None } };
    let ok = flag(&v, "ok");
    CrmChanged { ok, reason: if ok { None } else { Some(opt_text(&v, "reason").unwrap_or_else(|| "refused".to_owned())) }, why: why_of(&v, "why") }
}

/// One team job as the Mac last pushed it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct TeamJob {
    pub key: String,
    /// `ok`, `warn`, `red`, `stale`, `paused`, `running` or `unknown` (the same words as the Jobs page).
    pub state: String,
    pub paused: bool,
    pub last_ok: Option<String>,
    pub next: Option<String>,
    /// A subset of `run`, `pause`, `resume`: what this row allows.
    pub actions: Vec<String>,
}

/// A request waiting for the Mac (`id` is kun's; `by` is a login).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct JobRequest {
    pub id: String,
    pub key: String,
    pub verb: String,
    pub by: String,
    pub at: String,
}

/// The team's jobs and the requests still waiting.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct TeamJobs {
    pub jobs: Vec<TeamJob>,
    pub pushed_at: Option<String>,
    pub pending: Vec<JobRequest>,
}

/// Reads `GET /jobs`; a job with an unknown verb keeps the rest of its verbs.
#[must_use]
pub fn parse_team_jobs(text: &str) -> TeamJobs {
    let Some(v) = parse_json(text) else { return TeamJobs::default() };
    let verbs = |j: &Value| list(j, "actions").iter().filter_map(Value::as_str).filter(|a| VERBS.contains(a)).map(str::to_owned).collect::<Vec<_>>();
    TeamJobs {
        jobs: list(&v, "jobs")
            .iter()
            .filter(|j| valid_job_key(&text_of(j, "key")))
            .map(|j| TeamJob { key: text_of(j, "key"), state: opt_text(j, "state").unwrap_or_else(|| "unknown".to_owned()), paused: flag(j, "paused"), last_ok: opt_text(j, "lastOk"), next: opt_text(j, "next"), actions: verbs(j) })
            .collect(),
        pushed_at: opt_text(&v, "pushedAt"),
        pending: list(&v, "pending")
            .iter()
            .filter(|p| valid_job_key(&text_of(p, "key")) && VERBS.contains(&text_of(p, "verb").as_str()))
            .map(|p| JobRequest { id: text_of(p, "id"), key: text_of(p, "key"), verb: text_of(p, "verb"), by: text_of(p, "by"), at: text_of(p, "at") })
            .collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "123e4567-e89b-12d3-a456-426614174000";

    #[test]
    fn scope_and_ids_are_checked() {
        assert!(check_scope("hogwarts", "leads").is_ok());
        assert!(check_scope("souq", "leads").is_err());
        assert!(check_scope("mkan", "wave").is_err());
        assert!(check_id(ID).is_ok());
        assert!(check_id("../x").is_err());
        assert!(valid_job_key("hermes:hogwarts-crm-activity"));
        assert!(!valid_job_key("a b") && !valid_job_key("") && !valid_job_key("../x"));
    }

    #[test]
    fn texts_are_trimmed_and_bounded() {
        assert_eq!(clean_name("  مدرسة النور ").unwrap(), "مدرسة النور");
        assert!(clean_name("   ").is_err());
        assert!(clean_name(&"x".repeat(121)).is_err());
        assert!(clean_name("a\nb").is_err());
        assert_eq!(clean_city(Some(" ")).unwrap(), None);
        assert!(clean_city(Some(&"x".repeat(81))).is_err());
        assert_eq!(clean_query(None).unwrap(), "");
        assert!(clean_query(Some(&"x".repeat(81))).is_err());
        assert!(clean_note("  ").is_err());
        assert!(clean_note(&"x".repeat(501)).is_err());
        assert_eq!(clean_note(" hi ").unwrap(), "hi");
    }

    #[test]
    fn a_phone_is_international_and_never_repeated() {
        assert_eq!(clean_phone(None).unwrap(), None);
        assert_eq!(clean_phone(Some("  ")).unwrap(), None);
        assert_eq!(clean_phone(Some("+249 91 234 5678")).unwrap().as_deref(), Some("+249912345678"));
        assert_eq!(clean_phone(Some("00249912345678")).unwrap().as_deref(), Some("+249912345678"));
        let e = clean_phone(Some("0912345678")).unwrap_err().to_string();
        assert!(!e.contains("912345678"), "the number never comes back in an error");
        assert!(clean_phone(Some("249912345678")).is_err(), "no plus, no 00");
        assert!(clean_phone(Some("+0912345678")).is_err());
        assert!(clean_phone(Some("+1234567")).is_err());
        assert!(clean_phone(Some("+1234567890123456")).is_err());
        assert!(clean_phone(Some("+249+9123456789")).is_err());
        assert!(clean_phone(Some("+249abc912345")).is_err());
    }

    #[test]
    fn a_change_is_exactly_one_thing() {
        assert_eq!(Change::of(Some("WARM"), None, None).unwrap(), Change::Stage("WARM".to_owned()));
        assert_eq!(Change::of(None, Some(ID), None).unwrap().field(), "ownerId");
        assert_eq!(Change::of(None, None, Some("+249912345678")).unwrap().field(), "phone");
        assert!(Change::of(Some("WARM"), Some(ID), None).is_err());
        assert!(Change::of(None, None, None).is_err());
        assert!(Change::of(Some("warm"), None, None).is_err());
        assert!(Change::of(None, Some("x"), None).is_err());
        assert!(Change::of(None, None, Some("0912345678")).is_err());
    }

    #[test]
    fn a_board_is_read_leniently() {
        let text = format!(
            r#"{{"canAdd":true,"canOwn":false,"stages":[{{"id":"PROSPECT","inSub":true,"why":null}},{{"id":"SHORTLISTED","inSub":true,"why":{{"en":"Starts outreach","ar":"يبدأ"}}}},{{"inSub":true}}],
            "members":[{{"id":"{ID}","name":"Aseel"}},{{"name":"x"}}],
            "records":[{{"id":"{ID}","name":"School","stage":"PROSPECT","ownerId":null,"owner":null,"line":"Khartoum","phone":"249912345678"}},{{"id":"bad","name":"x"}}],"more":true}}"#
        );
        let l = parse_list(&text);
        assert!(l.can_add && !l.can_own && l.more);
        assert_eq!(l.stages.len(), 2, "a stage with no id is dropped");
        assert!(l.stages[0].why.is_none() && l.stages[1].why.as_ref().is_some_and(|w| w.en == "Starts outreach"));
        assert_eq!(l.members.len(), 1);
        assert_eq!(l.records.len(), 1, "a record with no uuid is dropped");
        assert_eq!(l.records[0].line, "Khartoum");
        assert_eq!(l.records[0].owner_id, "");
        assert_eq!(parse_list("nope"), CrmList::default());
    }

    #[test]
    fn a_refusal_is_data() {
        let dup = parse_added(&format!(r#"{{"ok":false,"reason":"duplicate","matches":[{{"id":"{ID}","name":"School","stage":"WARM"}}]}}"#));
        assert!(!dup.ok && dup.reason.as_deref() == Some("duplicate") && dup.matches.len() == 1 && dup.id.is_none());
        let made = parse_added(&format!(r#"{{"ok":true,"id":"{ID}"}}"#));
        assert!(made.ok && made.id.as_deref() == Some(ID) && made.reason.is_none());
        let c = parse_changed(r#"{"ok":false,"reason":"confirm","why":{"en":"Creates a lead","ar":"ينشئ"}}"#);
        assert!(!c.ok && c.reason.as_deref() == Some("confirm") && c.why.is_some());
        assert_eq!(parse_changed(r#"{"ok":false,"reason":"use_paid"}"#).reason.as_deref(), Some("use_paid"));
        assert!(parse_changed(r#"{"ok":true}"#).ok);
        assert!(!parse_changed("").ok);
    }

    #[test]
    fn team_jobs_keep_only_known_keys_and_verbs() {
        let t = parse_team_jobs(
            r#"{"jobs":[{"key":"sales-sync","state":"ok","paused":false,"lastOk":"2026-12-08T05:00:00Z","next":null,"actions":["run","pause","log"]},{"key":"a b","state":"ok"}],
            "pushedAt":"2026-12-08T06:00:00Z","pending":[{"id":"r1","key":"sales-sync","verb":"run","by":"ali","at":"2026-12-08T06:01:00Z"},{"id":"r2","key":"x","verb":"delete"}]}"#,
        );
        assert_eq!(t.jobs.len(), 1);
        assert_eq!(t.jobs[0].actions, vec!["run", "pause"]);
        assert_eq!(t.jobs[0].last_ok.as_deref(), Some("2026-12-08T05:00:00Z"));
        assert_eq!(t.pending.len(), 1);
        assert_eq!(parse_team_jobs("x"), TeamJobs::default());
    }
}
