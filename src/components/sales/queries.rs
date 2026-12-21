use std::path::{Path, PathBuf};

use super::{
    actions::{kun, remote},
    config::{DEFAULT_TWENTY, HTTP_TIMEOUT, KEY_NAME, MAX_PAGES, OPEN_FILTER, OWNER_KEYCHAIN},
    metrics::parse_metrics,
    parse::{
        bad, parse_companies, parse_members, parse_today, proposals, read_small, with_owners,
        with_previews,
    },
    remote,
    types::{Company, SalesError, SalesState},
    validation::{is_open_stage, pct_encode},
};
use crate::profile::{self, OsStore};

/// The hogwarts checkout: `$HOGWARTS_DIR`, else `<home>/hogwarts`.
pub(super) fn hogwarts_dir(home: &Path) -> PathBuf {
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
    SalesState { today, waves, metrics, out: None }
}

pub(super) fn twenty_base() -> String {
    std::env::var("TWENTY_API_URL").ok().map(|u| u.trim().trim_end_matches('/').to_owned()).filter(|u| u.starts_with("https://")).unwrap_or_else(|| DEFAULT_TWENTY.to_owned())
}

/// The CRM key for a Sales session's MCP server: the value `TWENTY_API_KEY` takes in that child's
/// environment only (see `chat`), `None` when this machine has none.
#[must_use]
pub(crate) fn crm_key() -> Option<String> {
    twenty_key().ok()
}

/// The Twenty key: the profile's secret first, then the environment, then the owner's Keychain. Never leaves Rust.
pub(super) fn twenty_key() -> Result<String, SalesError> {
    let from_profile = profile::current().ok().and_then(|r| profile::read_secret(&OsStore, &r, KEY_NAME).ok().flatten());
    from_profile
        .or_else(|| std::env::var(KEY_NAME).ok())
        // The owner's key sits in his Keychain, where every other tool of his reads it.
        .or_else(|| profile::keychain_get(OWNER_KEYCHAIN.0, OWNER_KEYCHAIN.1))
        .map(|k| k.trim().to_owned())
        .filter(|k| !k.is_empty())
        .ok_or_else(|| bad("the CRM key is not set on this machine (TWENTY_API_KEY)"))
}

pub(super) async fn twenty_get(client: &reqwest::Client, key: &str, path: &str) -> Result<String, SalesError> {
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

pub(super) fn client() -> Result<reqwest::Client, SalesError> {
    reqwest::Client::builder().timeout(HTTP_TIMEOUT).build().map_err(|_| SalesError::Run("could not start the network client".to_owned()))
}

/// The companies Twenty returns for one REST `filter`, every page of them. The filter runs on the
/// server: reading all ~4,000 companies to keep a handful took about a minute and timed out the names.
pub(super) async fn companies_where(filter: &str) -> Result<Vec<Company>, SalesError> {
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

/// The open companies (not cold, not lost) with their stage, read from Twenty now. The command below and the intent
/// engine's school options both call it.
pub(crate) async fn open_companies() -> Result<Vec<Company>, SalesError> {
    if remote() {
        return remote::pipeline(&kun()?).await;
    }
    Ok(companies_where(OPEN_FILTER).await?.into_iter().filter(|c| is_open_stage(&c.stage)).collect())
}
