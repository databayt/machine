//! sales/funding — the Funding & Programs board (Twenty `fundingProgram`, Databayt workspace) as one screen state.
//!
//! Local (the owner's Mac, which holds the Databayt workspace key): programs are read from Twenty REST and merged with the
//! newest wave file `<kun>/jobs/funding/waves/f<N>.proposal.json` (`$KUN_DIR` or `~/kun`; a missing or broken file is no wave).
//! Remote (a teammate): `remote.rs` reads the same shape from kun. Both modes return [`FundingState`].
//! The key comes from the profile secret `TWENTY_DATABAYT_API_KEY`, the environment, then the Keychain
//! (service `databayt-twenty`, account `databayt`) and never leaves Rust. A status change patches `fundingProgram.status`; notes are not
//! written locally (Twenty's note-target link for a custom object is unclear) and are only passed on to kun in remote mode.

use std::{fs, path::Path};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use ts_rs::TS;

use super::{SalesError, bad, client, list, num, opt_text, parse_json, pct_encode, read_small, text_of, twenty_base, valid_company_id};
use crate::profile::{self, OsStore};

/// The statuses a person may move a program to.
pub const FUNDING_STATUSES: [&str; 6] = ["PREPARING", "SUBMITTED", "INTERVIEW", "ACCEPTED", "REJECTED", "CLAIMED"];
const KEY_NAME: &str = "TWENTY_DATABAYT_API_KEY";
const KEYCHAIN: (&str, &str) = ("databayt-twenty", "databayt");
/// The longest note, in characters.
pub const MAX_NOTE: usize = 500;
const MAX_PAGES: usize = 10;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase", default)]
pub struct FundingApproval {
    pub by: String,
    pub at: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase", default)]
pub struct FundingWave {
    pub id: String,
    pub approved: Option<FundingApproval>,
    pub program_ids: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase", default)]
pub struct FundingProgram {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    #[ts(rename = "type")]
    pub kind: String,
    pub status: String,
    pub rung: Option<u32>,
    pub deadline: Option<String>,
    pub country: Option<String>,
    pub amount_usd: Option<f64>,
    pub equity: Option<String>,
    pub apply_url: Option<String>,
    pub program_url: Option<String>,
    pub beneficiary: Option<String>,
    pub in_wave: bool,
    pub variant: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase", default)]
pub struct FundingState {
    pub as_of: Option<String>,
    pub wave: Option<FundingWave>,
    pub programs: Vec<FundingProgram>,
}

/// A parsed wave: its header and the `(program id, variant)` rows.
pub type WaveFile = (FundingWave, Vec<(String, Option<String>)>);

/// Wave programs first, then deadline ascending with no deadline last; name and id keep the order steady.
pub fn sort_programs(programs: &mut [FundingProgram]) {
    programs.sort_by(|a, b| {
        b.in_wave
            .cmp(&a.in_wave)
            .then_with(|| match (&a.deadline, &b.deadline) {
                (Some(x), Some(y)) => x.cmp(y),
                (Some(_), None) => std::cmp::Ordering::Less,
                (None, Some(_)) => std::cmp::Ordering::Greater,
                (None, None) => std::cmp::Ordering::Equal,
            })
            .then_with(|| a.name.cmp(&b.name))
            .then_with(|| a.id.cmp(&b.id))
    });
}

/// A status a person may set.
///
/// # Errors
/// When it is not one of [`FUNDING_STATUSES`].
pub fn check_status(status: &str) -> Result<(), SalesError> {
    if FUNDING_STATUSES.contains(&status) { Ok(()) } else { Err(bad("not a funding status")) }
}

/// Id, status and note checked before anything is sent; returns the trimmed note.
///
/// # Errors
/// When the id, status or note is not acceptable.
pub fn check_change<'a>(id: &str, status: &str, note: Option<&'a str>) -> Result<Option<&'a str>, SalesError> {
    if !valid_company_id(id) {
        return Err(bad("not a program id"));
    }
    check_status(status)?;
    let note = note.map(str::trim).filter(|n| !n.is_empty());
    if note.is_some_and(|n| n.chars().count() > MAX_NOTE) {
        return Err(bad("the note is too long (500 characters at most)"));
    }
    Ok(note)
}

/// A link as Twenty may hold it: a plain string, or a LINKS object (`primaryLinkUrl`). Only https links count.
fn link_of(v: &Value, key: &str) -> Option<String> {
    let url = match v.get(key) {
        Some(Value::String(s)) => s.trim().to_owned(),
        Some(o @ Value::Object(_)) => text_of(o, "primaryLinkUrl").trim().to_owned(),
        _ => String::new(),
    };
    Some(url).filter(|u| u.starts_with("https://") || u.starts_with("http://"))
}

/// Programs from a Twenty REST answer; a row with no valid id is dropped. Returns the next cursor too.
#[must_use]
pub fn parse_programs(text: &str) -> (Vec<FundingProgram>, Option<String>) {
    let Some(v) = parse_json(text) else { return (Vec::new(), None) };
    let rows = v.get("data").map_or(&[][..], |d| list(d, "fundingPrograms"));
    let programs = rows
        .iter()
        .filter_map(|r| {
            let id = text_of(r, "id");
            if !valid_company_id(&id) {
                return None;
            }
            Some(FundingProgram {
                id,
                name: text_of(r, "name"),
                kind: text_of(r, "programType"),
                status: text_of(r, "status"),
                rung: r.get("ladderRung").and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok()),
                deadline: opt_text(r, "deadline"),
                country: opt_text(r, "country"),
                amount_usd: num(r, "amountUsd"),
                equity: opt_text(r, "equity"),
                apply_url: link_of(r, "applyUrl"),
                program_url: link_of(r, "programUrl"),
                beneficiary: opt_text(r, "beneficiary"),
                in_wave: false,
                variant: None,
            })
        })
        .collect();
    let page = v.get("pageInfo");
    let next = page.filter(|p| p.get("hasNextPage").and_then(Value::as_bool) == Some(true)).and_then(|p| opt_text(p, "endCursor"));
    (programs, next)
}

/// A wave proposal: `{ wave, rows: [{ id, variant }], approved: { by, at } | null }`; none when it is not one.
#[must_use]
pub fn parse_wave_file(text: &str) -> Option<WaveFile> {
    let v = parse_json(text)?;
    let id = text_of(&v, "wave");
    if !super::valid_wave(&id) {
        return None;
    }
    let rows: Vec<(String, Option<String>)> =
        list(&v, "rows").iter().map(|r| (text_of(r, "id"), opt_text(r, "variant"))).filter(|(i, _)| valid_company_id(i)).collect();
    let approved = v.get("approved").filter(|a| a.is_object()).map(|a| FundingApproval { by: text_of(a, "by"), at: text_of(a, "at") }).filter(|a| !a.by.is_empty());
    let program_ids = rows.iter().map(|(i, _)| i.clone()).collect();
    Some((FundingWave { id, approved, program_ids }, rows))
}

/// The wave file with the highest `f<N>` in `dir`; none when there is none.
#[must_use]
pub fn newest_wave(dir: &Path) -> Option<WaveFile> {
    let mut best: Option<(u64, std::path::PathBuf)> = None;
    for e in fs::read_dir(dir).ok()?.filter_map(Result::ok) {
        let name = e.file_name().to_string_lossy().into_owned();
        let Some(n) = name.strip_prefix('f').and_then(|r| r.strip_suffix(".proposal.json")).and_then(|d| d.parse::<u64>().ok()) else { continue };
        if best.as_ref().is_none_or(|(b, _)| n > *b) {
            best = Some((n, e.path()));
        }
    }
    read_small(&best?.1).and_then(|t| parse_wave_file(&t))
}

/// Programs merged with the wave (`inWave`, `variant`, ids the wave names that Twenty lacks are ignored in `programs`), sorted.
#[must_use]
pub fn merge(mut programs: Vec<FundingProgram>, wave: Option<WaveFile>, as_of: Option<String>) -> FundingState {
    let wave = wave.map(|(w, rows)| {
        for p in &mut programs {
            if let Some((_, variant)) = rows.iter().find(|(i, _)| *i == p.id) {
                p.in_wave = true;
                p.variant = variant.clone();
            }
        }
        w
    });
    sort_programs(&mut programs);
    FundingState { as_of, wave, programs }
}

/// The state from kun's answer (the same shape); a broken answer is empty, the order is re-applied.
#[must_use]
pub fn parse_state(text: &str) -> FundingState {
    let mut s: FundingState = serde_json::from_str(text).unwrap_or_default();
    s.programs.retain(|p| valid_company_id(&p.id));
    sort_programs(&mut s.programs);
    s
}

/// Whether this Mac holds the Databayt workspace key.
#[must_use]
pub fn has_key() -> bool {
    key().is_ok()
}

/// The Databayt workspace key: profile secret, environment, Keychain. Never leaves Rust.
fn key() -> Result<String, SalesError> {
    let from_profile = profile::current().ok().and_then(|r| profile::read_secret(&OsStore, &r, KEY_NAME).ok().flatten());
    from_profile
        .or_else(|| std::env::var(KEY_NAME).ok())
        .or_else(|| profile::keychain_get(KEYCHAIN.0, KEYCHAIN.1))
        .map(|k| k.trim().to_owned())
        .filter(|k| !k.is_empty())
        .ok_or_else(|| bad("the Databayt CRM key is not set on this machine"))
}

fn kun_dir() -> Option<std::path::PathBuf> {
    std::env::var("KUN_DIR").ok().map(|d| d.trim().to_owned()).filter(|d| !d.is_empty()).map(std::path::PathBuf::from).or_else(|| dirs::home_dir().map(|h| h.join("kun")))
}

/// The local state: every program from Twenty plus the newest wave file.
///
/// # Errors
/// When the key is missing or the CRM cannot be read.
pub async fn local_state() -> Result<FundingState, SalesError> {
    let (key, http) = (key()?, client()?);
    let mut programs = Vec::new();
    let mut cursor: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let mut path = String::from("fundingPrograms?limit=200&depth=0");
        if let Some(c) = &cursor {
            path.push_str("&starting_after=");
            path.push_str(&pct_encode(c));
        }
        let res = http.get(format!("{}/rest/{path}", twenty_base())).bearer_auth(&key).send().await.map_err(|_| SalesError::Run("could not reach the CRM".to_owned()))?;
        if !res.status().is_success() {
            return Err(SalesError::Run(format!("the CRM answered {}", res.status().as_u16())));
        }
        let text = res.text().await.map_err(|_| SalesError::Run("could not read the CRM answer".to_owned()))?;
        let (rows, next) = parse_programs(&text);
        programs.extend(rows);
        match next {
            Some(n) => cursor = Some(n),
            None => break,
        }
    }
    let wave = kun_dir().and_then(|d| newest_wave(&d.join("jobs/funding/waves")));
    Ok(merge(programs, wave, Some(chrono_free_now())))
}

/// UTC `YYYY-MM-DDTHH:MM:SSZ` from the system clock, without a date crate.
fn chrono_free_now() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let (days, rem) = (i64::try_from(secs / 86_400).unwrap_or(0), secs % 86_400);
    // Civil-from-days (Howard Hinnant).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", rem / 3600, rem % 3600 / 60, rem % 60)
}

/// Patches one program's status in Twenty. The note is not written (see the module doc).
///
/// # Errors
/// When the change is not acceptable, the key is missing or the CRM refuses.
pub async fn local_set_status(id: &str, status: &str, note: Option<&str>) -> Result<(), SalesError> {
    check_change(id, status, note)?;
    let res = client()?
        .patch(format!("{}/rest/fundingPrograms/{id}", twenty_base()))
        .bearer_auth(key()?)
        .json(&json!({ "status": status }))
        .send()
        .await
        .map_err(|_| SalesError::Run("could not reach the CRM".to_owned()))?;
    if res.status().is_success() { Ok(()) } else { Err(SalesError::Run(format!("the CRM answered {}", res.status().as_u16()))) }
}

/// Only web links are opened from a program row.
///
/// # Errors
/// When the link is not an http(s) URL.
pub fn check_open_url(url: &str) -> Result<(), SalesError> {
    if url.len() <= 2000 && (url.starts_with("https://") || url.starts_with("http://")) && !url.chars().any(|c| c.is_control() || c.is_whitespace()) {
        Ok(())
    } else {
        Err(bad("not a web link"))
    }
}

#[cfg(test)]
#[allow(clippy::assert_is_empty)]
mod tests {
    use super::*;

    const A: &str = "123e4567-e89b-12d3-a456-426614174001";
    const B: &str = "123e4567-e89b-12d3-a456-426614174002";
    const C: &str = "123e4567-e89b-12d3-a456-426614174003";

    fn prog(id: &str, deadline: Option<&str>, in_wave: bool) -> FundingProgram {
        FundingProgram { id: id.to_owned(), name: id.to_owned(), deadline: deadline.map(str::to_owned), in_wave, ..Default::default() }
    }

    #[test]
    fn only_the_six_statuses_pass() {
        for s in FUNDING_STATUSES {
            assert!(check_status(s).is_ok(), "{s}");
        }
        for s in ["ELIGIBLE", "TO_REVIEW", "NOT_ELIGIBLE", "submitted", "", "DROP"] {
            assert!(check_status(s).is_err(), "{s}");
        }
        assert!(check_change("x", "SUBMITTED", None).is_err());
        assert!(check_change(A, "SUBMITTED", Some(&"x".repeat(501))).is_err());
        assert_eq!(check_change(A, "SUBMITTED", Some("  hi ")).unwrap(), Some("hi"));
    }

    #[test]
    fn sort_is_wave_first_then_deadline_with_nulls_last() {
        let mut v = vec![prog(C, None, false), prog(B, Some("2026-12-20T00:00:00Z"), false), prog(A, Some("2026-12-30T00:00:00Z"), true), prog("123e4567-e89b-12d3-a456-426614174004", Some("2026-12-01T00:00:00Z"), true)];
        sort_programs(&mut v);
        let ids: Vec<&str> = v.iter().map(|p| p.id.as_str()).collect();
        assert_eq!(ids, ["123e4567-e89b-12d3-a456-426614174004", A, B, C]);
    }

    #[test]
    fn twenty_rows_read_both_link_shapes() {
        let text = format!(
            r#"{{"data":{{"fundingPrograms":[
            {{"id":"{A}","name":"Solve","programType":"GRANT","status":"ELIGIBLE","ladderRung":3,"deadline":"2026-12-20T12:00:00.000Z","country":"GLOBAL","amountUsd":150000,"equity":"NONE","applyUrl":"https://a.example/apply","programUrl":{{"primaryLinkUrl":"https://p.example","primaryLinkLabel":""}},"beneficiary":"DATABAYT"}},
            {{"id":"{B}","name":"Open","programType":"VC","status":"TO_REVIEW","ladderRung":null,"deadline":null,"amountUsd":null,"applyUrl":{{"primaryLinkUrl":"javascript:x"}},"programUrl":""}},
            {{"id":"bad","name":"x"}}]}},"pageInfo":{{"hasNextPage":true,"endCursor":"abc"}}}}"#
        );
        let (p, next) = parse_programs(&text);
        assert_eq!(next.as_deref(), Some("abc"));
        assert_eq!(p.len(), 2, "a row with no valid id is dropped");
        assert_eq!((p[0].kind.as_str(), p[0].rung, p[0].amount_usd), ("GRANT", Some(3), Some(150_000.0)));
        assert_eq!(p[0].apply_url.as_deref(), Some("https://a.example/apply"));
        assert_eq!(p[0].program_url.as_deref(), Some("https://p.example"));
        assert_eq!((p[1].apply_url.clone(), p[1].program_url.clone(), p[1].deadline.clone(), p[1].rung), (None, None, None, None), "only web links survive");
        assert!(parse_programs("nope").0.is_empty());
    }

    #[test]
    fn the_wave_file_is_tolerated_and_merged() {
        let f = format!(r#"{{"wave":"f2","rows":[{{"id":"{A}","variant":"grant-ar@1"}},{{"id":"{C}"}},{{"id":"junk"}}],"approved":{{"by":"abdout","at":"2026-12-05T10:00:00Z"}}}}"#);
        let (w, rows) = parse_wave_file(&f).unwrap();
        assert_eq!(w.program_ids, vec![A, C]);
        assert_eq!(w.approved, Some(FundingApproval { by: "abdout".to_owned(), at: "2026-12-05T10:00:00Z".to_owned() }));
        let s = merge(vec![prog(B, Some("2026-12-01T00:00:00Z"), false), prog(A, None, false)], Some((w, rows)), None);
        assert_eq!(s.programs[0].id, A);
        assert!(s.programs[0].in_wave);
        assert_eq!(s.programs[0].variant.as_deref(), Some("grant-ar@1"));
        assert!(!s.programs[1].in_wave);
        assert!(parse_wave_file(r#"{"wave":"../x","rows":[]}"#).is_none());
        assert!(parse_wave_file("nope").is_none());
        let none = parse_wave_file(r#"{"wave":"f3","rows":[],"approved":null}"#).unwrap().0;
        assert!(none.approved.is_none());
        let s = merge(vec![prog(A, None, false)], None, None);
        assert!(s.wave.is_none() && !s.programs[0].in_wave);
    }

    #[test]
    fn the_newest_wave_file_wins_and_a_missing_folder_is_none() {
        let dir = tempfile::tempdir().unwrap();
        assert!(newest_wave(&dir.path().join("nope")).is_none());
        assert!(newest_wave(dir.path()).is_none());
        fs::write(dir.path().join("f2.proposal.json"), r#"{"wave":"f2","rows":[]}"#).unwrap();
        fs::write(dir.path().join("f10.proposal.json"), r#"{"wave":"f10","rows":[]}"#).unwrap();
        fs::write(dir.path().join("f9.approved.json"), "{}").unwrap();
        assert_eq!(newest_wave(dir.path()).unwrap().0.id, "f10");
    }

    #[test]
    fn kun_answers_are_re_sorted_and_broken_ones_are_empty() {
        let text = format!(r#"{{"asOf":"t","wave":null,"programs":[{{"id":"{B}","name":"b","type":"GRANT","status":"ELIGIBLE","deadline":null,"inWave":false}},{{"id":"{A}","name":"a","type":"VC","status":"ELIGIBLE","deadline":"2026-12-01T00:00:00Z","inWave":false}},{{"id":"x"}}]}}"#);
        let s = parse_state(&text);
        assert_eq!(s.programs.iter().map(|p| p.id.as_str()).collect::<Vec<_>>(), [A, B]);
        assert_eq!(parse_state("nope"), FundingState::default());
    }

    #[test]
    fn the_fixture_round_trips_in_contract_shape() {
        let s = parse_state(include_str!("fixtures/funding.json"));
        assert_eq!(s.programs.len(), 4);
        assert_eq!(s.programs[0].name, "Sample Sponsor Programme", "wave first, soonest deadline first");
        assert!(s.programs[1].in_wave && !s.programs[2].in_wave);
        assert_eq!(s.programs[3].deadline, None, "no deadline sorts last among the rest");
        assert_eq!(s.wave.as_ref().unwrap().approved.as_ref().unwrap().by, "tester");
        let json = serde_json::to_value(&s).unwrap();
        assert!(json["programs"][0].get("type").is_some() && json["programs"][0].get("inWave").is_some(), "the camelCase contract keys");
    }

    #[test]
    fn only_web_links_open() {
        assert!(check_open_url("https://x.example/a?b=1").is_ok());
        assert!(check_open_url("file:///etc/passwd").is_err());
        assert!(check_open_url("https://x.example/a b").is_err());
    }

    #[test]
    fn the_clock_reads_as_iso() {
        let t = chrono_free_now();
        assert_eq!(t.len(), 20);
        assert!(t.starts_with("20") && t.ends_with('Z'));
    }
}
