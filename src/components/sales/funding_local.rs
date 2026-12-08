use serde_json::json;

use super::{
    SalesError,
    funding::{
        FundingState, KEYCHAIN, KEY_NAME, MAX_PAGES, check_change, merge, newest_wave,
        parse_programs,
    },
    parse::bad,
    pct_encode,
    queries::{client, twenty_base},
};
use crate::profile::{self, OsStore};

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
pub(super) fn chrono_free_now() -> String {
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
