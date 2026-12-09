//! shim — what really runs behind an npm `.cmd` launcher on Windows.
//!
//! npm installs each CLI as three files: `codex` (a Unix shell script), `codex.cmd` and `codex.ps1`.
//! Only the `.cmd` can start, and Rust's std refuses line breaks in batch-file arguments (the prompt
//! is an argument), so a `.cmd` is never started itself when the node script or `.exe` it wraps can be.
//! The parsing is pure (`parse`) so it is tested against real shim texts on every OS.

use std::{
    ffi::OsString,
    io::Read,
    path::{Path, PathBuf},
};

/// The most of a shim that is read. npm's are about 1 KB; anything bigger is not one.
const SHIM_CAP: u64 = 16 * 1024;

/// What a shim starts.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Plan {
    /// `node <flags> <script>`.
    Node { flags: Vec<String>, script: PathBuf },
    /// A packaged program (`pnpm.exe`, a native build shipped inside the package).
    Exe(PathBuf),
}

/// The program and leading arguments that really run `path`. A `.cmd` that is an npm or pnpm shim becomes
/// node plus its script, or its `.exe`; anything unreadable or unknown, and every other path, comes back as it is.
pub(crate) fn command_for_in(path: &Path, dirs: &[PathBuf]) -> (PathBuf, Vec<OsString>) {
    let own = || (path.to_path_buf(), Vec::new());
    let is_cmd = path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("cmd"));
    let (true, Some(dir)) = (is_cmd, path.parent()) else {
        return own();
    };
    let Some(text) = read_small(path) else {
        return own();
    };
    match parse(&text, dir) {
        Some(Plan::Exe(exe)) if exe.is_file() => (exe, Vec::new()),
        Some(Plan::Node { flags, script }) if script.is_file() => {
            // The node beside the shim is the one the shim itself prefers.
            let beside = dir.join("node.exe");
            let node = if beside.is_file() {
                Some(beside)
            } else {
                super::locate::pick_binary("node", dirs, true)
            };
            let Some(node) = node else { return own() };
            let mut lead: Vec<OsString> = flags.into_iter().map(OsString::from).collect();
            lead.push(script.into_os_string());
            (node, lead)
        }
        _ => own(),
    }
}

/// The text of a small file; `None` when it is missing, too big or not readable.
fn read_small(path: &Path) -> Option<String> {
    let file = std::fs::File::open(path).ok()?;
    if file.metadata().ok()?.len() > SHIM_CAP {
        return None;
    }
    let mut bytes = Vec::new();
    file.take(SHIM_CAP).read_to_end(&mut bytes).ok()?;
    Some(
        String::from_utf8_lossy(&bytes)
            .trim_start_matches('\u{feff}')
            .to_owned(),
    )
}

/// A word of the launch line and whether it was quoted.
type Word = (String, bool);

/// Splits a batch line into words, keeping a quoted word whole (spaces, Arabic letters and all).
fn words(line: &str) -> Vec<Word> {
    let (mut out, mut cur) = (Vec::new(), String::new());
    let (mut open, mut quoted, mut started) = (false, false, false);
    for c in line.chars() {
        if c == '"' {
            quoted |= !started;
            started = true;
            open = !open;
        } else if c.is_whitespace() && !open {
            if started {
                out.push((std::mem::take(&mut cur), quoted));
            }
            (quoted, started) = (false, false);
        } else {
            cur.push(c);
            started = true;
        }
    }
    if started {
        out.push((cur, quoted));
    }
    out
}

/// The folder variable npm (`%dp0%`) and pnpm (`%~dp0`) both use for "the folder of this shim".
fn after_dp0(word: &str) -> Option<&str> {
    word.strip_prefix("%dp0%")
        .or_else(|| word.strip_prefix("%~dp0"))
}

/// `%dp0%\node_modules\x\bin\x.js` in `dir`; `None` for anything with another variable or a drive in it.
fn resolve(word: &str, dir: &Path) -> Option<PathBuf> {
    let rest = after_dp0(word)?;
    if rest.contains(['%', ':']) {
        return None;
    }
    let mut out = dir.to_path_buf();
    let mut any = false;
    for part in rest
        .split(['\\', '/'])
        .filter(|p| !p.is_empty() && *p != ".")
    {
        out.push(part);
        any = true;
    }
    any.then_some(out)
}

fn has_ext(word: &str, ext: &str) -> bool {
    Path::new(word)
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case(ext))
}

/// What the shim `text` (in folder `dir`) starts: the last line that passes `%*` on is the launch line.
/// `None` for a text that is not an npm or pnpm shim.
pub(crate) fn parse(text: &str, dir: &Path) -> Option<Plan> {
    let line = text
        .lines()
        .map(|l| l.trim().trim_start_matches('@'))
        .rev()
        .find(|l| l.ends_with("%*"))?;
    let all = words(line);
    let (_, args) = all.split_last()?;
    let start = args.iter().position(|(w, q)| {
        if *q {
            w == "%_prog%" || after_dp0(w).is_some()
        } else {
            w.eq_ignore_ascii_case("node")
        }
    })?;
    let (prog, rest) = (&args[start].0, &args[start + 1..]);
    let bare_node = !args[start].1 && prog.eq_ignore_ascii_case("node");
    let node_exe = after_dp0(prog).is_some() && prog.to_ascii_lowercase().ends_with("\\node.exe");
    let runs_node = bare_node || node_exe || prog == "%_prog%";
    if runs_node {
        let at = rest.iter().position(|(_, q)| *q)?;
        let flags: Vec<String> = rest[..at].iter().map(|(w, _)| w.clone()).collect();
        if flags
            .iter()
            .any(|f| !f.starts_with('-') || f.contains(['%', '&', '|', '^', '<', '>']))
            || at + 1 != rest.len()
        {
            return None;
        }
        let script = &rest[at].0;
        let ok = ["js", "cjs", "mjs"].iter().any(|e| has_ext(script, e));
        return (ok.then(|| resolve(script, dir)).flatten())
            .map(|script| Plan::Node { flags, script });
    }
    (rest.is_empty() && has_ext(prog, "exe"))
        .then(|| resolve(prog, dir))
        .flatten()
        .map(Plan::Exe)
}

#[cfg(test)]
#[path = "shim_test.rs"]
mod tests;
