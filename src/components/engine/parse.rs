/// Removes ANSI escape sequences (colors, cursor moves, OSC titles) and bare carriage
/// returns, so captured terminal output reads as plain text.
#[must_use]
pub fn strip_ansi(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\u{1b}' => match chars.peek() {
                Some('[') => {
                    chars.next();
                    // CSI: parameters/intermediates, then one final byte 0x40..=0x7e.
                    for n in chars.by_ref() {
                        if ('\u{40}'..='\u{7e}').contains(&n) {
                            break;
                        }
                    }
                }
                Some(']') => {
                    chars.next();
                    // OSC: ends at BEL or ESC \.
                    while let Some(n) = chars.next() {
                        if n == '\u{7}' {
                            break;
                        }
                        if n == '\u{1b}' {
                            chars.next();
                            break;
                        }
                    }
                }
                Some(_) => {
                    chars.next();
                }
                None => {}
            },
            '\r' => {
                // "\r\n" is a newline; a lone "\r" is a progress redraw, drop it.
                if chars.peek() != Some(&'\n') {
                    // keep the redraw's last state by discarding what came before on this line
                    if let Some(pos) = out.rfind('\n') {
                        out.truncate(pos + 1);
                    } else {
                        out.clear();
                    }
                }
            }
            c => out.push(c),
        }
    }
    out
}

/// Parses the output of `git rev-list --count HEAD..@{u}`.
#[must_use]
pub fn parse_behind(output: &str) -> Option<u32> {
    output.trim().parse().ok()
}

/// Whether `git pull --ff-only` found nothing to do.
#[must_use]
pub fn summarize_pull(output: &str) -> bool {
    let lower = output.to_lowercase();
    lower.contains("already up to date") || lower.contains("already up-to-date")
}

/// Splits `git log -1 --format=%h%x09%s` into (sha, subject).
#[must_use]
pub fn parse_head(output: &str) -> Option<(String, String)> {
    let line = output.lines().next()?.trim();
    let (sha, subject) = line.split_once('\t')?;
    (!sha.is_empty()).then(|| (sha.to_string(), subject.trim().to_string()))
}

/// Cuts text to at most `max` bytes on a char boundary, keeping the tail (the verdict).
#[must_use]
pub fn clip_tail(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_string();
    }
    let mut start = text.len() - max;
    while !text.is_char_boundary(start) {
        start += 1;
    }
    format!("…\n{}", &text[start..])
}

/// The `(status, path)` entries of `git status --porcelain -z`. A rename or copy carries its origin as one
/// more entry, which is dropped. Pure.
#[must_use]
pub fn parse_porcelain_z(raw: &[u8]) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let mut parts = raw.split(|b| *b == 0).filter(|p| !p.is_empty());
    while let Some(entry) = parts.next() {
        let text = String::from_utf8_lossy(entry);
        let Some((status, path)) = text.split_at_checked(3) else {
            continue;
        };
        let status = status.trim_end().to_owned();
        if status.starts_with(['R', 'C']) || status.ends_with(['R', 'C']) {
            parts.next();
        }
        out.push((status, path.to_owned()));
    }
    out
}
