//! A shell command split into the simple commands it runs, so a rule for `git status` cannot be used to smuggle
//! `git status && rm -rf x` past the gate.

/// The simple commands of `cmd`: split at `&&`, `||`, `;`, `|`, `&`, newlines, `$(`, backticks and parentheses,
/// outside single quotes (double quotes still split at `$(` and backticks, which the shell runs there too).
/// Leading `NAME=value` assignments are dropped from each.
#[must_use]
pub fn segments(cmd: &str) -> Vec<String> {
    let chars: Vec<char> = cmd.chars().collect();
    let (mut out, mut cur) = (Vec::new(), String::new());
    let (mut single, mut double) = (false, false);
    let mut i = 0;
    let mut cut = |cur: &mut String| {
        let s = strip_assignments(cur.trim());
        if !s.is_empty() {
            out.push(s.to_owned());
        }
        cur.clear();
    };
    while i < chars.len() {
        let c = chars[i];
        let next = chars.get(i + 1).copied();
        match c {
            '\\' if !single => {
                cur.push(c);
                if let Some(n) = next {
                    cur.push(n);
                }
                i += 2;
                continue;
            }
            '\'' if !double => single = !single,
            '"' if !single => double = !double,
            _ => {}
        }
        if single {
            cur.push(c);
        } else if c == '`' || (c == '$' && next == Some('(')) {
            cut(&mut cur);
            i += usize::from(c == '$');
        } else if double && c != ')' {
            cur.push(c);
        } else if matches!(c, ';' | '\n' | '|' | '&' | '(' | ')') {
            cut(&mut cur);
            if matches!(next, Some(n) if n == c && matches!(c, '&' | '|')) {
                i += 1;
            }
        } else {
            cur.push(c);
        }
        i += 1;
    }
    cut(&mut cur);
    out
}

fn strip_assignments(mut s: &str) -> &str {
    loop {
        let word = s.split_whitespace().next().unwrap_or_default();
        let Some((name, _)) = word.split_once('=') else { return s };
        if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') || name.starts_with(|c: char| c.is_ascii_digit()) {
            return s;
        }
        s = s[word.len()..].trim_start();
    }
}

/// `spec` against one simple command: `prefix:*` (the prefix then end or a space), `a*b` (glob), else exact.
#[must_use]
pub fn spec_matches(spec: &str, command: &str) -> bool {
    let command = command.trim();
    if let Some(prefix) = spec.strip_suffix(":*") {
        let prefix = prefix.trim_end();
        return command == prefix || command.strip_prefix(prefix).is_some_and(|rest| rest.starts_with(char::is_whitespace));
    }
    if spec.contains('*') {
        let re: String = spec.split('*').map(regex::escape).collect::<Vec<_>>().join(".*");
        return regex::Regex::new(&format!("^(?s){re}$")).is_ok_and(|r| r.is_match(command));
    }
    spec.trim() == command
}
