use super::types::{Seat, TaskPage, WebError};
use super::config::PAGE_HOST;

/// A seat id is a short lowercase word: it names a file and a webview label, so nothing else passes.
#[must_use]
pub fn valid_seat_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 24 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
}

/// Parses `index.json`: rows with a valid id and an https url; anything else is dropped.
///
/// # Errors
/// When the text is not a JSON array of seats.
pub fn parse_index(text: &str) -> Result<Vec<Seat>, WebError> {
    let rows: Vec<Seat> = serde_json::from_str(text).map_err(|_| WebError::NoIndex)?;
    Ok(rows
        .into_iter()
        .filter(|s| valid_seat_id(&s.id) && s.url.starts_with("https://") && !s.name.trim().is_empty())
        .collect())
}

/// Only https pages may load in a seat (never `tauri://`, `file:`, `data:` or a custom scheme), plus the blank start page.
#[must_use]
pub fn allowed_navigation(url: &tauri::Url) -> bool {
    url.scheme() == "https" || url.as_str() == "about:blank"
}

/// Google's own sign-in page. Google refuses to sign anyone in from an embedded browser (WebView2 on Windows): it
/// shows its create-account form instead (machine#198). On Windows a seat never goes there; the person signs in with
/// the site's email code instead.
#[must_use]
pub(super) fn google_signin(url: &tauri::Url) -> bool {
    matches!(url.host_str(), Some("accounts.google.com" | "accounts.youtube.com"))
}

/// Which site may use the microphone in a seat webview: only ChatGPT, for its voice mode (machine#183). Nothing gets the
/// camera, and every other request is refused (with no handler WKWebView would grant them all, silently).
#[must_use]
pub(super) fn mic_allowed(url: Option<&tauri::Url>) -> bool {
    url.is_some_and(|u| u.scheme() == "https" && matches!(u.host_str(), Some("chatgpt.com" | "www.chatgpt.com")))
}

/// A page id names a webview label: only the two in-app pages pass.
#[must_use]
pub fn valid_page_id(id: &str) -> bool {
    matches!(id, "help" | "mathematics")
}

/// An in-app page loads only over https on exactly `kun.databayt.org` (default port, no credentials).
#[must_use]
pub fn page_url_ok(url: &tauri::Url) -> bool {
    url.scheme() == "https" && url.host_str() == Some(PAGE_HOST) && url.port().is_none() && url.username().is_empty() && url.password().is_none()
}

/// Parses a page address, or says why it is refused.
///
/// # Errors
/// When the text is not an https address on `kun.databayt.org`.
pub fn parse_page_url(text: &str) -> Result<tauri::Url, WebError> {
    let url: tauri::Url = text.parse().map_err(|_| WebError::BadPage)?;
    if page_url_ok(&url) { Ok(url) } else { Err(WebError::BadPage) }
}

/// A task id is a short lowercase word with dashes (`github-device`): it names a file and a webview label.
#[must_use]
pub fn valid_task_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 32 && !id.starts_with('-') && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Parses the tasks `index.json`: rows with a valid id and an https url; anything else is dropped.
///
/// # Errors
/// When the text is not a JSON array of task pages.
pub fn parse_task_index(text: &str) -> Result<Vec<TaskPage>, WebError> {
    let rows: Vec<TaskPage> = serde_json::from_str(text).map_err(|_| WebError::NoIndex)?;
    Ok(rows.into_iter().filter(|t| valid_task_id(&t.id) && t.url.starts_with("https://")).collect())
}
