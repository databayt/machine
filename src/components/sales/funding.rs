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
use serde_json::Value;
use ts_rs::TS;

use super::{
    SalesError,
    parse::{bad, list, num, opt_text, parse_json, read_small, text_of},
    scorecard::Scorecard,
    valid_company_id,
};

pub use super::funding_local::{has_key, local_set_status, local_state};

/// The statuses a person may move a program to.
pub const FUNDING_STATUSES: [&str; 6] = ["PREPARING", "SUBMITTED", "INTERVIEW", "ACCEPTED", "REJECTED", "CLAIMED"];

pub(super) const KEY_NAME: &str = "TWENTY_DATABAYT_API_KEY";

pub(super) const KEYCHAIN: (&str, &str) = ("databayt-twenty", "databayt");

/// The longest note, in characters.
pub const MAX_NOTE: usize = 500;

pub(super) const MAX_PAGES: usize = 10;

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
    /// The wave's programs by status (filled in by `scorecard::scored` before the screen gets the board).
    pub scorecard: Scorecard,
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
    FundingState { as_of, wave, programs, scorecard: Scorecard::default() }
}

/// The state from kun's answer (the same shape); a broken answer is empty, the order is re-applied.
#[must_use]
pub fn parse_state(text: &str) -> FundingState {
    let mut s: FundingState = serde_json::from_str(text).unwrap_or_default();
    s.programs.retain(|p| valid_company_id(&p.id));
    sort_programs(&mut s.programs);
    s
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
#[path = "funding_test.rs"]
mod tests;
