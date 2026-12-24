use std::{fs, path::{Path, PathBuf}, process::Stdio, time::Duration};

use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::Value;
use tokio::process::Command;

use super::{
    config::{LOG_KINDS, MAX_NOTE, MAX_TOUCH, PNPM10},
    parse::{bad, opt_text, parse_json, read_small, text_of},
    queries::hogwarts_dir,
    types::{Draft, Edited, Logged, Ran, Rendered, SalesError},
    validation::{valid_company_id, valid_wave},
};
use crate::profile;

// ---------------------------------------------------------------------------------------------
// The funnel scripts: no shell, GUI-safe PATH with pnpm 10 first
// ---------------------------------------------------------------------------------------------

/// The argument vector after `pnpm`: `<flag> --dir <hogwarts> exec tsx scripts/funnel/<script>.ts <rest...>`. The flag stops
/// pnpm from refusing to run a script because the checkout's install is behind its lockfile; it installs nothing.
pub(super) fn funnel_args(hogwarts: &Path, script: &str, rest: &[String]) -> Vec<String> {
    let mut args: Vec<String> = ["--config.verify-deps-before-run=false", "--dir", &hogwarts.display().to_string(), "exec", "tsx", &format!("scripts/funnel/{script}.ts")].map(str::to_owned).to_vec();
    args.extend(rest.iter().cloned());
    args
}

/// The argument vector for editing a message: the text travels as base64, so no line of it can read as an argument.
///
/// # Errors
/// When the id is not a variant id, or the text is empty or too long.
pub(super) fn edit_args(hogwarts: &Path, variant_id: &str, body: &str) -> Result<Vec<String>, SalesError> {
    let plain = |c: char| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '@');
    if variant_id.is_empty() || variant_id.len() > 64 || variant_id.starts_with('-') || !variant_id.chars().all(plain) {
        return Err(bad("not a message id"));
    }
    if body.trim().is_empty() || body.chars().count() > 4000 {
        return Err(bad("the message is empty or too long"));
    }
    Ok(funnel_args(hogwarts, "variant", &["edit".to_owned(), variant_id.to_owned(), format!("--body={}", STANDARD.encode(body))]))
}

/// The edit script's one JSON line.
///
/// # Errors
/// With the script's own reason when it refused, or when it printed no such line.
pub(super) fn parse_edit(stdout: &str) -> Result<Edited, SalesError> {
    let v = last_json_line(stdout).ok_or_else(|| SalesError::Run("the edit printed no answer".to_owned()))?;
    if v.get("ok").and_then(Value::as_bool) != Some(true) {
        return Err(SalesError::Run(text_of(&v, "error")));
    }
    let kept = v.get("kept").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).map(str::to_owned).collect()).unwrap_or_default();
    Ok(Edited { variant_id: text_of(&v, "variantId"), kept })
}

/// The argument vector for approving: `... next-wave.ts --approve <wave> --by <login>`.
///
/// # Errors
/// When the wave id or the login is not a plain name.
pub fn approve_args(hogwarts: &Path, wave: &str, login: &str) -> Result<Vec<String>, SalesError> {
    if !valid_wave(wave) {
        return Err(bad("not a wave id"));
    }
    if !profile::valid_login(login) {
        return Err(bad("this machine has no valid login to approve with"));
    }
    Ok(funnel_args(hogwarts, "next-wave", &["--approve".to_owned(), wave.to_owned(), "--by".to_owned(), login.to_owned()]))
}

/// What the log script takes, checked; every value is one vector entry (`--note=<text>` so a leading dash is only text).
///
/// # Errors
/// When the company id, kind, login, note, wave or touch is not acceptable.
pub fn log_args(hogwarts: &Path, company_id: &str, kind: &str, login: &str, note: Option<&str>, wave: Option<&str>, touch: Option<u32>) -> Result<Vec<String>, SalesError> {
    if !valid_company_id(company_id) {
        return Err(bad("not a company id"));
    }
    if !LOG_KINDS.contains(&kind) {
        return Err(bad("not a kind of touch"));
    }
    if !profile::valid_login(login) {
        return Err(bad("this machine has no valid login to record with"));
    }
    let mut rest = vec![format!("--company={company_id}"), format!("--kind={kind}"), format!("--by={login}")];
    if let Some(n) = note.map(str::trim).filter(|n| !n.is_empty()) {
        if n.chars().count() > MAX_NOTE {
            return Err(bad("the note is too long (500 characters at most)"));
        }
        if n.chars().any(|c| c == '\0' || (c.is_control() && c != '\n' && c != '\t')) {
            return Err(bad("the note has a character that cannot be saved"));
        }
        rest.push(format!("--note={n}"));
    }
    if let Some(w) = wave {
        if !valid_wave(w) {
            return Err(bad("not a wave id"));
        }
        rest.push(format!("--wave={w}"));
    }
    if let Some(t) = touch {
        if !(1..=MAX_TOUCH).contains(&t) {
            return Err(bad("not a touch number"));
        }
        rest.push(format!("--touch={t}"));
    }
    Ok(funnel_args(hogwarts, "log", &rest))
}

/// The argument vector for rendering a school's next message.
///
/// # Errors
/// When the company id is not a UUID.
pub fn render_args(hogwarts: &Path, company_id: &str) -> Result<Vec<String>, SalesError> {
    if !valid_company_id(company_id) {
        return Err(bad("not a company id"));
    }
    Ok(funnel_args(hogwarts, "render", &[format!("--company={company_id}")]))
}

/// The last `max` characters of a run's output (the end is where the answer is).
#[must_use]
pub fn tail(text: &str, max: usize) -> String {
    let t = text.trim();
    let n = t.chars().count();
    if n <= max { t.to_owned() } else { t.chars().skip(n - max).collect() }
}

/// The last line of stdout that is a JSON object (a package manager may print a banner before it).
fn last_json_line(text: &str) -> Option<Value> {
    text.lines().rev().map(str::trim).filter(|l| l.starts_with('{')).find_map(parse_json)
}

/// The answer object of a script that prints one JSON line: `{"ok":true,...}` is returned; `{"ok":false,"error":..}` and anything else is an error.
pub(super) fn script_answer(text: &str, what: &str) -> Result<Value, SalesError> {
    let Some(v) = last_json_line(text) else { return Err(SalesError::Run(format!("the {what} script printed no answer"))) };
    match v.get("ok").and_then(Value::as_bool) {
        Some(true) => Ok(v),
        Some(false) => Err(SalesError::Run(opt_text(&v, "error").map_or_else(|| format!("the {what} script failed"), |e| tail(&e, 300)))),
        None => Err(SalesError::Run(format!("the {what} script printed no answer"))),
    }
}

/// `log.ts`'s one JSON line.
///
/// # Errors
/// When it said `ok: false` or printed nothing usable.
pub fn parse_log(text: &str) -> Result<Logged, SalesError> {
    let v = script_answer(text, "log")?;
    let event = text_of(&v, "event");
    if event.is_empty() {
        return Err(SalesError::Run("the log script printed no answer".to_owned()));
    }
    Ok(Logged { wave: opt_text(&v, "wave").filter(|w| valid_wave(w)), event, stage: opt_text(&v, "stage") })
}

/// `render.ts`'s one JSON line.
///
/// # Errors
/// When it said `ok: false`, printed nothing usable, or approved a message with no text.
pub fn parse_render(text: &str) -> Result<Rendered, SalesError> {
    let v = script_answer(text, "render")?;
    if v.get("approved").and_then(Value::as_bool) != Some(true) {
        return Ok(Rendered::default());
    }
    let body = opt_text(&v, "text").filter(|t| !t.trim().is_empty()).ok_or_else(|| SalesError::Run("the render script returned no text".to_owned()))?;
    let wave = opt_text(&v, "wave").filter(|w| valid_wave(w)).ok_or_else(|| SalesError::Run("the render script returned no wave".to_owned()))?;
    let touch = v.get("touch").and_then(Value::as_u64).and_then(|t| u32::try_from(t).ok()).filter(|t| (1..=MAX_TOUCH).contains(t));
    Ok(Rendered { approved: true, wave: Some(wave), lane: opt_text(&v, "lane"), variant_id: opt_text(&v, "variantId"), touch, text: Some(body) })
}

/// The newest draft of a company under `drafts/<wave>/<companyId>-t<n>.md`: by modified time, then touch, then wave name.
#[must_use]
pub fn newest_draft(drafts: &Path, company_id: &str) -> Option<Draft> {
    if !valid_company_id(company_id) {
        return None;
    }
    let prefix = format!("{company_id}-t");
    let mut found: Vec<(std::time::SystemTime, u32, String, PathBuf)> = Vec::new();
    for dir in fs::read_dir(drafts).ok()?.filter_map(Result::ok) {
        let wave = dir.file_name().to_string_lossy().into_owned();
        if !valid_wave(&wave) || !dir.path().is_dir() {
            continue;
        }
        for f in fs::read_dir(dir.path()).into_iter().flatten().filter_map(Result::ok) {
            let name = f.file_name().to_string_lossy().into_owned();
            let Some(n) = name.strip_prefix(&prefix).and_then(|r| r.strip_suffix(".md")) else { continue };
            let Some(touch) = n.parse::<u32>().ok().filter(|_| n.chars().all(|c| c.is_ascii_digit())) else { continue };
            let Ok(modified) = f.metadata().and_then(|m| m.modified()) else { continue };
            found.push((modified, touch, wave.clone(), f.path()));
        }
    }
    found.sort();
    while let Some((_, touch, wave, path)) = found.pop() {
        if let Some(text) = read_small(&path) {
            return Some(Draft { wave, touch, text });
        }
    }
    None
}

/// The PATH the scripts run with: pnpm 10's folder first, then the usual tool folders.
#[must_use]
pub fn script_path(home: &Path, dirs: &[PathBuf]) -> std::ffi::OsString {
    let mut all = vec![home.join(PNPM10)];
    all.extend(dirs.iter().cloned());
    crate::driver::run_path(&all)
}

/// The first `pnpm` along a PATH (on Windows `pnpm.exe`, then `pnpm.cmd`; never the Unix script beside them).
#[must_use]
pub fn find_pnpm(path: &std::ffi::OsStr) -> Option<PathBuf> {
    let dirs: Vec<PathBuf> = std::env::split_paths(path).collect();
    crate::driver::find_binary("pnpm", &dirs)
}

/// The home folder and the hogwarts checkout, which must hold `scripts/funnel/<script>.ts`.
pub(super) fn checkout(script: &str) -> Result<(PathBuf, PathBuf), SalesError> {
    let home = dirs::home_dir().ok_or_else(|| SalesError::Run("could not find the home folder".to_owned()))?;
    let hogwarts = hogwarts_dir(&home);
    if !hogwarts.join(format!("scripts/funnel/{script}.ts")).is_file() {
        return Err(SalesError::Run("the hogwarts checkout was not found (HOGWARTS_DIR)".to_owned()));
    }
    Ok((home, hogwarts))
}

/// Runs `pnpm <args>` (built by `approve_args`, `log_args` or `render_args`) in the checkout with no shell.
pub(super) async fn run_pnpm(home: &Path, hogwarts: &Path, args: Vec<String>, timeout: Duration) -> Result<Ran, SalesError> {
    let path = script_path(home, &crate::driver::search_dirs());
    let pnpm = find_pnpm(&path).ok_or_else(|| SalesError::Run("pnpm was not found on this computer".to_owned()))?;
    let dirs: Vec<PathBuf> = std::env::split_paths(&path).collect();
    let (program, lead) = crate::driver::command_for_in(&pnpm, &dirs);
    let out = tokio::time::timeout(
        timeout,
        crate::quiet::hidden(Command::new(program))
            .args(lead)
            .args(args)
            .current_dir(hogwarts)
            .env("PATH", path)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| SalesError::Run(format!("timed out after {} s", timeout.as_secs())))?
    .map_err(|e| SalesError::Run(format!("could not run: {e}")))?;
    Ok(Ran { ok: out.status.success(), stdout: String::from_utf8_lossy(&out.stdout).into_owned(), stderr: String::from_utf8_lossy(&out.stderr).into_owned() })
}

/// The line that says why a run failed: the last non-empty line of stderr, else of stdout.
pub(super) fn failure_line(ran: &Ran) -> String {
    let line = ran.stderr.lines().rev().chain(ran.stdout.lines().rev()).find(|l| !l.trim().is_empty()).unwrap_or("no output");
    tail(line, 300)
}

/// A failed parse of a failed run that printed no JSON at all reads as the run's own failure line.
pub(super) fn or_failure<T>(parsed: Result<T, SalesError>, ran: &Ran) -> Result<T, SalesError> {
    match parsed {
        Err(_) if !ran.ok && last_json_line(&ran.stdout).is_none() => Err(SalesError::Run(failure_line(ran))),
        other => other,
    }
}
