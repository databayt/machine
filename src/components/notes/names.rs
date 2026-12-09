use std::{path::Path, time::UNIX_EPOCH};

use super::store::{MAX_PATH_CHARS, file_of};

/// `YYYY-MM-DD` of an RFC 3339 time.
#[must_use]
pub fn date_of(iso: &str) -> String {
    iso.chars().take(10).collect()
}

/// `HHmm` of an RFC 3339 time.
#[must_use]
pub fn hhmm_of(iso: &str) -> String {
    iso.chars().skip(11).take(5).filter(|c| *c != ':').collect()
}

/// Now, RFC 3339 UTC.
#[must_use]
pub fn now_iso() -> String {
    crate::network::iso_from_unix(
        std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_secs()),
    )
}

// ---- conflict copies ---------------------------------------------------------------------------

/// `<stem> conflict <login> <YYYY-MM-DD> <HHmm>.md` beside `path` (parentheses are not allowed by
/// the path rule), unique under `dir`.
#[must_use]
pub fn conflict_path(dir: &Path, path: &str, login: &str, now: &str) -> String {
    let login = if crate::profile::valid_login(login) { login } else { "local" };
    let (folder, name) = path.rsplit_once('/').map_or(("", path), |(f, n)| (f, n));
    let stem = name.strip_suffix(".md").unwrap_or(name);
    let tag = format!(" conflict {login} {} {}", date_of(now), hhmm_of(now));
    let room = MAX_PATH_CHARS.saturating_sub(folder.chars().count() + 1 + tag.chars().count() + 8);
    let stem: String = stem.chars().take(room).collect();
    let stem = stem.trim_end_matches([' ', '.']);
    let prefix = if folder.is_empty() { String::new() } else { format!("{folder}/") };
    let mut candidate = format!("{prefix}{stem}{tag}.md");
    let mut n = 2;
    while file_of(dir, &candidate).exists() {
        candidate = format!("{prefix}{stem}{tag} {n}.md");
        n += 1;
    }
    candidate
}

/// Whether a path names a conflict copy made by [`conflict_path`].
#[must_use]
pub fn is_conflict(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    let stem = name.strip_suffix(".md").unwrap_or(name);
    let Some(at) = stem.rfind(" conflict ") else {
        return false;
    };
    // `<login> <YYYY-MM-DD> <HHmm>` and, for a second copy, ` <n>`.
    let parts: Vec<&str> = stem[at + " conflict ".len()..].split(' ').collect();
    let digits = |s: &str, n: usize| s.len() == n && s.chars().all(|c| c.is_ascii_digit());
    let date_ok = |d: &str| {
        d.len() == 10
            && d.chars().enumerate().all(|(i, c)| if i == 4 || i == 7 { c == '-' } else { c.is_ascii_digit() })
    };
    matches!(parts.len(), 3 | 4)
        && crate::profile::valid_login(parts[0])
        && date_ok(parts[1])
        && digits(parts[2], 4)
        && parts.get(3).is_none_or(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()))
}
