use super::{
    bus_types::{BusRequest, Mode, Raw, Target},
    config::{AGENTS, HUB_PERSON_ONLY, HUB_SEAT, IMAGE_SEATS, RATIOS},
    validation::valid_id,
};
use crate::driver::DriverKind;

/// The id of an agent as `targets.json` and `agent:<id>` name it.
#[must_use]
pub fn agent_id(kind: DriverKind) -> &'static str {
    match kind {
        DriverKind::Claude => "claude",
        DriverKind::Codex => "codex",
        DriverKind::Agy => "agy",
        DriverKind::Opencode => "opencode",
        DriverKind::Hermes => "hermes",
        DriverKind::Free => "free",
        DriverKind::Web => "web",
        DriverKind::Native => "native",
    }
}

pub(super) fn agent_name(kind: DriverKind) -> &'static str {
    AGENTS.iter().find(|(k, _)| *k == kind).map_or(agent_id(kind), |(_, n)| n)
}

/// Whether a request file is a bus request (it names a `target`) and not a seat request.
#[must_use]
pub fn is_bus_text(text: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(text).is_ok_and(|v| v.get("target").is_some())
}

/// Reads a bus request: the file name gives the id and the body must agree; the target must be one of the
/// five agents, one of the picture seats or `chat`; the prompt must be there and not too large.
///
/// # Errors
/// The reason, as the client reads it in `error`.
pub fn parse_bus(stem: &str, text: &str) -> Result<BusRequest, String> {
    if !valid_id(stem) {
        return Err("bad request id".to_owned());
    }
    let raw: Raw = serde_json::from_str(text).map_err(|e| format!("unreadable request: {e}"))?;
    if raw.id != stem {
        return Err("the request id does not match its file name".to_owned());
    }
    let target = match raw.target.split_once(':') {
        None if raw.target == "chat" => Target::Chat,
        Some(("agent", id)) => AGENTS.iter().find(|(k, _)| agent_id(*k) == id).map(|(k, _)| Target::Agent(*k)).ok_or_else(|| format!("unknown agent `{}`", id.chars().take(32).collect::<String>()))?,
        Some(("image", seat)) if IMAGE_SEATS.contains(&seat) => Target::Image(seat.to_owned()),
        Some(("image", HUB_SEAT)) => return Err(format!("refused: {HUB_PERSON_ONLY}")),
        Some(("image", seat)) => return Err(format!("unknown picture seat `{}`", seat.chars().take(32).collect::<String>())),
        _ => return Err("unknown target: use agent:<id>, image:<seat> or chat".to_owned()),
    };
    if raw.prompt.trim().is_empty() {
        return Err("the prompt is empty".to_owned());
    }
    if raw.prompt.len() > crate::brainstorm::MAX_PROMPT_BYTES {
        return Err(format!("the prompt is larger than {} bytes", crate::brainstorm::MAX_PROMPT_BYTES));
    }
    let mode = match raw.mode.as_deref() {
        None | Some("review") => Mode::Review,
        Some("work") => Mode::Work,
        Some(_) => return Err("unknown mode: use review or work".to_owned()),
    };
    if let Some(r) = raw.ratio.as_deref()
        && !RATIOS.contains(&r)
    {
        return Err(format!("unknown ratio `{}`", r.chars().take(12).collect::<String>()));
    }
    Ok(BusRequest { id: raw.id, target, prompt: raw.prompt, mode, from: raw.from.filter(|f| !f.is_empty()), title: clean_title(raw.title.as_deref().unwrap_or_default()), ratio: raw.ratio })
}

/// A title for the chat: one line, no control characters, at most 120 characters.
#[must_use]
pub fn clean_title(raw: &str) -> String {
    raw.split(|c: char| c.is_control() || c.is_whitespace()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ").chars().take(120).collect()
}

/// `text` cut to at most `max` bytes on a character boundary.
#[must_use]
pub fn cap(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_owned();
    }
    let mut end = max;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_owned()
}
