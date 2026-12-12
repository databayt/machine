use std::{path::Path, time::Duration};

use serde_json::Value;

use super::{
    config::{ACTIONS, LIST_TIMEOUT, LOG_BYTES, SCRIPT, STATES},
    types::{Job, JobList, JobsError},
    validation::{MODES, source_is_new, valid_key, valid_time},
};
use crate::server::{Call, Program, RunOut, Runner};

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key)
        .and_then(Value::as_str)
        .map(str::to_owned)
        .filter(|s| !s.is_empty())
}

fn flag(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn parse_job(v: &Value) -> Option<Job> {
    let key = text(v, "key").filter(|k| valid_key(k))?;
    let state = text(v, "state")
        .filter(|s| STATES.contains(&s.as_str()))
        .unwrap_or_else(|| "unknown".to_owned());
    let offered: Vec<&str> = v
        .get("actions")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    let actions = ACTIONS
        .iter()
        .filter(|a| offered.contains(a))
        .map(|a| (*a).to_owned())
        .collect();
    Some(Job {
        key,
        platform: text(v, "platform").unwrap_or_default(),
        repo: text(v, "repo").unwrap_or_default(),
        owner: text(v, "owner").unwrap_or_default(),
        schedule: text(v, "schedule").unwrap_or_default(),
        cron: text(v, "cron"),
        next: text(v, "next"),
        time: text(v, "time").filter(|t| valid_time(t)),
        purpose: text(v, "purpose").unwrap_or_default(),
        state,
        why: text(v, "why").unwrap_or_default(),
        needs_human: flag(v, "needs_human"),
        last_ok: text(v, "last_ok"),
        issue: text(v, "issue").filter(|u| {
            u.starts_with("https://github.com/databayt/")
                && !u.chars().any(|c| c.is_control() || c == ' ')
        }),
        label: text(v, "label"),
        logs: text(v, "logs"),
        paused: flag(v, "paused"),
        actions,
        modes: v.get("modes").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).filter(|m| MODES.contains(m)).map(str::to_owned).collect()),
        mode: text(v, "mode").filter(|m| MODES.contains(&m.as_str())),
        at: text(v, "at").filter(|t| valid_time(t)),
        every: v.get("every").and_then(Value::as_u64).and_then(|n| u8::try_from(n).ok()).filter(|n| (1..=24).contains(n)),
        waiting: text(v, "waiting"),
        last_run: text(v, "lastRun"),
    })
}

/// Reads `list --json`: an array. Rows that are not jobs are left out; anything that is not an array is None.
#[must_use]
pub fn parse_list(out: &str) -> Option<Vec<Job>> {
    let whole = serde_json::from_str::<Value>(out.trim())
        .ok()
        .filter(Value::is_array);
    let value = whole.or_else(|| {
        out.lines()
            .rev()
            .map(str::trim)
            .find(|l| l.starts_with('['))
            .and_then(|l| serde_json::from_str::<Value>(l).ok())
    })?;
    Some(value.as_array()?.iter().filter_map(parse_job).collect())
}

/// The last non-empty line of a failed run, preferring the script's own `error` field.
pub(super) fn failure(out: &RunOut) -> String {
    let from_json = |t: &str| {
        t.lines()
            .rev()
            .map(str::trim)
            .filter(|l| l.starts_with('{'))
            .find_map(|l| serde_json::from_str::<Value>(l).ok())
            .and_then(|v| text(&v, "error"))
    };
    let pick = |t: &str| {
        t.lines()
            .rev()
            .map(str::trim)
            .find(|l| !l.is_empty())
            .map(str::to_owned)
    };
    from_json(&out.stdout)
        .or_else(|| pick(&out.stderr))
        .or_else(|| pick(&out.stdout))
        .unwrap_or_else(|| "it failed without a message".to_owned())
        .chars()
        .take(200)
        .collect()
}

/// Cuts a log to its last [`LOG_BYTES`] bytes (on a character edge, from a line start when it can).
pub(super) fn tail_text(s: &str) -> String {
    if s.len() <= LOG_BYTES {
        return s.to_owned();
    }
    let mut at = s.len() - LOG_BYTES;
    while !s.is_char_boundary(at) {
        at += 1;
    }
    let cut = &s[at..];
    cut.split_once('\n')
        .map_or(cut, |(_, rest)| rest)
        .to_owned()
}
/// The call for one verb, after the source check: no script is `NoEngine`, a script without the marker is `Older`.
pub(super) fn call_for(kun: &Path, verb: &[String], timeout: Duration) -> Result<Call, JobsError> {
    let script = kun.join(SCRIPT);
    let source = std::fs::read_to_string(&script).map_err(|_| JobsError::NoEngine)?;
    if !source_is_new(&source) {
        return Err(JobsError::Older);
    }
    let mut args = vec![script.display().to_string()];
    args.extend(verb.iter().cloned());
    Ok(Call {
        program: Program::Node,
        args,
        timeout,
    })
}

fn words(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|p| (*p).to_owned()).collect()
}

/// The jobs. Never an error: a missing kun is unavailable with its line, an older one likewise, a failure with the script's.
pub async fn list_with<R: Runner>(runner: &R, kun: &Path) -> JobList {
    let call = match call_for(kun, &words(&["list", "--json"]), LIST_TIMEOUT) {
        Ok(c) => c,
        Err(e) => return JobList::unavailable(Some(e.to_string())),
    };
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => match parse_list(&out.stdout) {
            Some(jobs) => JobList {
                available: true,
                jobs,
                error: None,
            },
            None => JobList::unavailable(Some("the jobs could not be read".to_owned())),
        },
        Ok(out) => JobList::unavailable(Some(failure(&out))),
        Err(e) => JobList::unavailable(Some(e)),
    }
}
