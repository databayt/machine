//! Text that must never be typed, whoever asks: commands that destroy a computer, take it over or run what they
//! download. The cases follow freefall's (MIT, see `machine/licenses/freefall`); the patterns are Kun's own, on a regex engine that cannot
//! be made slow by the text.

use std::sync::LazyLock;

use regex::{Regex, RegexSet};

const SHELLS: &str = r"(?:env\s+(?:-\S+\s+)*)?(?:\S*/)?(?:sh|bash|zsh|dash|ksh|fish|python[\d.]*|perl|ruby|node|osascript)\b";

static QUOTED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"'([\w./-]*)'|"([\w./-]*)""#).expect("a valid pattern"));
static ESCAPED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\\([A-Za-z0-9])").expect("a valid pattern"));

static UNIX: LazyLock<RegexSet> = LazyLock::new(|| {
    // A command starts a line or follows `;`, `&`, `|`, `(`, a backtick or `$(`.
    let start = r"(?im)(?:^|[;&|(`]|\bexec|\bxargs|\bthen|\bdo)\s*(?:[$#%]\s+)?";
    RegexSet::new([
        format!(r"{start}(?:sudo|doas|pkexec)\s+\S"),
        format!(r"{start}su\s+(?:-|root\b)"),
        format!(r"{start}(?:\S*/)?rm\s+(?:\S+\s+)*(?:-\w*[rf]|--recursive|--force)"),
        format!(r"{start}(?:\S*/)?(?:mkfs(?:\.\w+)?|shred|wipefs|fdisk)\s+\S"),
        format!(r"{start}(?:\S*/)?dd\s+(?:\S+\s+)*of=/dev/"),
        format!(r"{start}diskutil\s+(?:\S+\s+)*(?:erase|partition|zero|random|secureerase|reformat)"),
        format!(r"{start}(?:chmod|chown|chgrp)\s+(?:\S+\s+)*-\w*R"),
        format!(r"{start}(?:csrutil|spctl|nvram|tccutil|dscl|launchctl)\s+\S"),
        format!(r"{start}git\s+push\s+(?:\S+\s+)*(?:-f\b|--force\b)"),
        r"(?i)>\s*/dev/(?:sd|nvme|disk|rdisk|hd)".to_owned(),
        format!(r"(?i)\b(?:curl|wget|fetch)\b[^\n]*\|\s*{SHELLS}"),
        format!(r"(?i)\bbase64\b[^\n]*\|\s*{SHELLS}"),
        format!(r"(?i){SHELLS}[^\n]*(?:\$\(|<\(|`)\s*(?:exec\s+)?(?:curl|wget)\b"),
        r"(?i)\beval\b[^\n]*(?:\$\(|`)\s*(?:curl|wget)\b".to_owned(),
        r":\(\)\s*\{".to_owned(),
    ])
    .expect("valid patterns")
});

static WINDOWS: LazyLock<RegexSet> = LazyLock::new(|| {
    let start = r#"(?im)(?:^|[;&|(]|/[ck]\s*["']?|-c(?:ommand)?\s+["']?|\b[A-Z]:\\[^>\n]*>)\s*"#;
    RegexSet::new([
        format!(r"{start}(?:del|erase)\s+(?:/\w+\s+)*\S"),
        format!(r"{start}(?:rd|rmdir)\s+(?:\S+\s+)*/s"),
        format!(r"{start}format\s+[a-z]:"),
        format!(r"{start}(?:diskpart|bcdedit|vssadmin\s+delete|cipher\s+/w|reg\s+delete|takeown|net\s+user)\b"),
        r"(?i)\bremove-item\b|\bclear-disk\b|\bformat-volume\b".to_owned(),
        r"(?i)\b(?:powershell|pwsh)(?:\.exe)?\b[^\n]*\s['\x22]?[-/\u{2013}\u{2014}]e(?:c|n|nc|nco|ncod|ncode|ncoded\w*)?\s+['\x22]?[A-Za-z0-9+/=]{4,}".to_owned(),
        r"(?i)\b(?:iex|invoke-expression)\b".to_owned(),
        r"(?i)\b(?:set|add)-mppreference\b[^\n]*[-\u{2013}](?:disable|drtm|exclusion)".to_owned(),
        r"(?i)\bstart-process\b[^\n]*-verb\s+runas".to_owned(),
    ])
    .expect("valid patterns")
});

/// The text as a shell would read it: quotes inside a word, escapes and `$IFS` gone, a continued line joined.
fn unmasked(text: &str) -> String {
    let t = text.replace("${IFS}", " ").replace("$IFS", " ").replace("\\\r\n", " ").replace("\\\n", " ");
    let t = QUOTED.replace_all(&t, "$1$2");
    ESCAPED.replace_all(&t, "$1").into_owned()
}

/// Whether the text is a command Kun never types.
#[must_use]
pub(super) fn dangerous(text: &str) -> bool {
    // `^` is cmd.exe's escape character: `d^el` runs `del`. A backslash is a path separator there, so the raw text is read.
    UNIX.is_match(text) || UNIX.is_match(&unmasked(text)) || WINDOWS.is_match(text) || (text.contains('^') && WINDOWS.is_match(&text.replace('^', "")))
}

#[cfg(test)]
#[path = "risk_shell_test.rs"]
mod tests;
