//! Going back inside a sign-in: a site's login walks through pages of other sites (Google, Apple, its own account
//! host), and a webview has no toolbar to walk out of them.

use std::time::Duration;

use tauri::{AppHandle, Manager, Runtime, Url};

use super::{
    backend::{Backend, webview_err},
    queries::{adapters_dir, find_seat},
    types::WebError,
};

/// How long a step back may take to change the address, and how often it is looked at.
const STEP_FOR: Duration = Duration::from_secs(2);
const LOOK_EVERY: Duration = Duration::from_millis(200);

fn host(url: &Url) -> &str {
    let h = url.host_str().unwrap_or_default();
    h.strip_prefix("www.").unwrap_or(h)
}

/// The page is another site's: a step of the sign-in, not the seat's own site. A page still blank is neither.
#[must_use]
pub(super) fn is_away(home: &str, page: &Url) -> bool {
    page.scheme() == "https" && home.parse::<Url>().is_ok_and(|h| host(&h) != host(page))
}

/// [`is_away`] for a seat by id and the address its page gives.
pub(super) fn seat_away(id: &str, page: Option<&str>) -> bool {
    let Some(page) = page.and_then(|p| p.parse::<Url>().ok()) else { return false };
    find_seat(&adapters_dir(&crate::engine::kun_dir()), id).is_ok_and(|s| is_away(&s.url, &page))
}

/// One step back when the seat is inside a sign-in. False when there is none to take: the seat is on its own site, or
/// the page did not move. The caller then leaves the seat.
pub(super) async fn step_back<R: Runtime>(app: &AppHandle<R>, id: &str) -> Result<bool, WebError> {
    let w = app.get_webview(&format!("web-{id}")).ok_or_else(|| WebError::NotOpen(id.to_owned()))?;
    let from = w.url().map_err(webview_err)?;
    if !seat_away(id, Some(from.as_str())) {
        return Ok(false);
    }
    w.eval("history.back()").map_err(webview_err)?;
    let mut waited = Duration::ZERO;
    while waited < STEP_FOR {
        tokio::time::sleep(LOOK_EVERY).await;
        waited += LOOK_EVERY;
        if w.url().map_err(webview_err)? != from {
            return Ok(true);
        }
    }
    Ok(false)
}

/// The seat's own first page again, from wherever the sign-in was.
pub(super) fn start_over<R: Runtime>(app: &AppHandle<R>, id: &str) -> Result<(), WebError> {
    let seat = find_seat(&adapters_dir(&crate::engine::kun_dir()), id)?;
    app.navigate_seat(id, &seat.url)
}

#[cfg(test)]
mod tests {
    use super::is_away;

    fn away(home: &str, page: &str) -> bool {
        is_away(home, &page.parse().unwrap())
    }

    #[test]
    fn a_sign_in_page_of_another_site_is_away() {
        assert!(away("https://claude.ai/new", "https://accounts.google.com/v3/signin/identifier"));
        assert!(away("https://chatgpt.com/", "https://auth.openai.com/log-in/password"));
        assert!(away("https://gemini.google.com/app", "https://accounts.google.com/"));
    }

    #[test]
    fn the_sites_own_pages_and_a_blank_one_are_not() {
        assert!(!away("https://claude.ai/new", "https://claude.ai/login"));
        assert!(!away("https://www.perplexity.ai/", "https://perplexity.ai/search"));
        assert!(!away("https://chatgpt.com/", "about:blank"));
        assert!(!away("not an address", "https://chatgpt.com/"));
    }
}
