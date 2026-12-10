//! Which addresses a seat thread may keep and when the seat has to move: pure, so it is tested without a page.

use super::validation::allowed_navigation;

/// What to do before a threaded ask.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Nav {
    /// The seat is already on the thread's page.
    Stay,
    /// Send the seat here first.
    Go(String),
}

fn parse(text: &str) -> Option<tauri::Url> {
    let url: tauri::Url = text.trim().parse().ok()?;
    (url.scheme() == "https" && allowed_navigation(&url) && url.host_str().is_some() && url.username().is_empty() && url.password().is_none()).then_some(url)
}

/// `https://host/path` without query, fragment or a trailing slash: how two addresses are compared.
fn norm(text: &str) -> Option<String> {
    let url = parse(text)?;
    Some(format!("https://{}{}", url.host_str()?, url.path().trim_end_matches('/')))
}

/// `/c/<id>` anywhere in the path (ChatGPT's own conversations, also inside a custom GPT's `/g/…/c/<id>`).
fn chatgpt_conversation(path: &str) -> bool {
    let parts: Vec<&str> = path.split('/').filter(|p| !p.is_empty()).collect();
    parts.windows(2).any(|w| w[0] == "c" && w[1].len() >= 8 && w[1].chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
}

/// The address to keep for a conversation, when `candidate` is one: https, the seat's own host, not the home page,
/// and for ChatGPT a `/c/<id>` path. Query and fragment are dropped. Other seats: any other path on the host.
#[must_use]
pub(super) fn conversation_url(seat: &str, candidate: &str, home: &str) -> Option<String> {
    let url = parse(candidate)?;
    let home_url = parse(home)?;
    if url.host_str() != home_url.host_str() || norm(candidate)? == norm(home)? {
        return None;
    }
    if seat == "chatgpt" && !chatgpt_conversation(url.path()) {
        return None;
    }
    if url.path().trim_matches('/').is_empty() {
        return None;
    }
    Some(format!("https://{}{}", url.host_str()?, url.path()))
}

/// Where the seat must be for this thread: its stored conversation, else the seat's home (a new conversation).
/// Nothing to do when the seat is already there.
#[must_use]
pub(super) fn nav_plan(stored: Option<&str>, home: &str, current: Option<&str>) -> Nav {
    let target = stored.unwrap_or(home);
    match (current.and_then(norm), norm(target)) {
        (Some(c), Some(t)) if c == t => Nav::Stay,
        _ => Nav::Go(target.to_owned()),
    }
}
