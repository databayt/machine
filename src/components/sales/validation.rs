use super::{config::{IDS_PER_FILTER, MAX_TEXT}, parse::{parse_json, text_of}};

/// A company id as Twenty writes it: a UUID (hex and dashes, 36 characters).
#[must_use]
pub fn valid_company_id(s: &str) -> bool {
    s.len() == 36 && s.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
}

/// A wave id: letters, digits, `-`, `_`, `.`; 1 to 64 characters; never `..` or a leading dot.
#[must_use]
pub fn valid_wave(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && !s.starts_with('.')
        && !s.contains("..")
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

/// Stages that are not an open deal: the cold list and the lost.
#[must_use]
pub fn is_open_stage(stage: &str) -> bool {
    let s = stage.trim().to_ascii_uppercase();
    !s.is_empty() && s != "COLD" && s != "LOST"
}

/// The `WhatsApp` digits of a company record: `schoolPhone`, else the `phones` composite. Empty when it has none.
#[must_use]
pub fn phone_digits(text: &str) -> String {
    let Some(v) = parse_json(text) else { return String::new() };
    let c = v.get("data").and_then(|d| d.get("company")).unwrap_or(&v);
    let digits = |s: &str| s.chars().filter(char::is_ascii_digit).collect::<String>();
    let direct = digits(&text_of(c, "schoolPhone"));
    if !direct.is_empty() {
        return direct;
    }
    let Some(p) = c.get("phones").filter(|p| p.is_object()) else { return String::new() };
    let number = digits(&text_of(p, "primaryPhoneNumber"));
    if number.is_empty() {
        return String::new();
    }
    let code = digits(&text_of(p, "primaryPhoneCallingCode"));
    if number.starts_with(&code) && number.len() > 10 { number } else { format!("{code}{number}") }
}

/// Percent-encodes every byte that is not unreserved (UTF-8 bytes of Arabic included).
#[must_use]
pub fn pct_encode(text: &str) -> String {
    text.bytes().map(|b| if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// The `https://wa.me/<digits>` address; none for fewer than 7 or more than 15 digits (the E.164 range).
#[must_use]
pub fn wa_url(digits: &str) -> Option<String> {
    (digits.len() >= 7 && digits.len() <= 15 && digits.chars().all(|c| c.is_ascii_digit())).then(|| format!("https://wa.me/{digits}"))
}

/// [`wa_url`] with `?text=<encoded>` when there is text; none for a blank or over-long text.
#[must_use]
pub fn wa_url_text(digits: &str, text: Option<&str>) -> Option<String> {
    let base = wa_url(digits)?;
    match text.map(str::trim_end) {
        None | Some("") => Some(base),
        Some(t) if t.chars().count() > MAX_TEXT => None,
        Some(t) => Some(format!("{base}?text={}", pct_encode(t))),
    }
}

/// `id[in]:[a,b]` for each run of at most [`IDS_PER_FILTER`] valid ids; none for none.
#[must_use]
pub fn ids_filters(ids: &[String]) -> Vec<String> {
    let valid: Vec<&str> = ids.iter().map(String::as_str).filter(|i| valid_company_id(i)).collect();
    valid.chunks(IDS_PER_FILTER).map(|c| format!("id[in]:[{}]", c.join(","))).collect()
}
