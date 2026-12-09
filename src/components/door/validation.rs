use super::types::Request;

/// A request id is the file's name: a short word of letters, digits and dashes (a uuid), nothing a path could use.
#[must_use]
pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && !id.starts_with('-') && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Reads a request: its file name gives the id, the body must agree with it, the seat must be one kun
/// lists with an adapter (`seats`), and the prompt must be there and not too large.
///
/// # Errors
/// The reason, as the client reads it in `error`.
pub fn parse_request(file_stem: &str, text: &str, seats: &[String]) -> Result<Request, String> {
    if !valid_id(file_stem) {
        return Err("bad request id".to_owned());
    }
    let req: Request = serde_json::from_str(text).map_err(|e| format!("unreadable request: {e}"))?;
    if req.id != file_stem {
        return Err("the request id does not match its file name".to_owned());
    }
    if !crate::brainstorm::valid_seat_id(&req.seat) || !seats.contains(&req.seat) {
        return Err(format!("unknown seat `{}`", req.seat.chars().take(32).collect::<String>()));
    }
    if req.prompt.trim().is_empty() {
        return Err("the prompt is empty".to_owned());
    }
    if req.prompt.len() > crate::brainstorm::MAX_PROMPT_BYTES {
        return Err(format!("the prompt is larger than {} bytes", crate::brainstorm::MAX_PROMPT_BYTES));
    }
    Ok(req)
}

/// The id a request file is named for: `<id>.json`; a temporary (`.tmp`) or any other file is not a request.
#[must_use]
pub fn request_stem(file_name: &str) -> Option<&str> {
    file_name.strip_suffix(".json").filter(|s| valid_id(s))
}
