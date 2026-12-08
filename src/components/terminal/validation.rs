use super::{config::MAX_NAME_CHARS, types::TerminalError};

/// A link to the chat session or task a terminal came from (`origin`, `task`): at most 128 characters
/// of `[A-Za-z0-9_.#:/-]`. `None` and a blank string both mean "no link".
pub(crate) fn clean_link(raw: Option<&str>, what: &'static str) -> Result<Option<String>, TerminalError> {
    let Some(t) = raw.map(str::trim).filter(|t| !t.is_empty()) else { return Ok(None) };
    if t.len() > 128 || !t.chars().all(|c| c.is_ascii_alphanumeric() || "_.#:/-".contains(c)) {
        return Err(TerminalError::Refused(what));
    }
    Ok(Some(t.to_owned()))
}

/// A page-chosen terminal id: short, plain, safe inside an event name.
pub(crate) fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// The tab name: trimmed, control characters dropped, at most 40 characters; empty means "use the default".
pub(crate) fn clean_name(raw: &str) -> String {
    raw.chars().filter(|c| !c.is_control()).collect::<String>().trim().chars().take(MAX_NAME_CHARS).collect::<String>().trim().to_owned()
}
