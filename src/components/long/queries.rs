use std::{path::Path, time::Duration};

use serde_json::Value;

use super::{
    config::{SCRIPT, STATUS_TIMEOUT},
    types::{LongError, LongList, LongRun, LongStarted, LongStep},
    validation::source_is_new,
};
use crate::{
    network::valid_task_id,
    server::{Call, Program, RunOut, Runner},
};

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).map(str::to_owned)
}

fn flag(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn whole(v: &Value) -> Option<u32> {
    v.as_u64().and_then(|n| u32::try_from(n).ok())
}

fn parse_run(v: &Value) -> Option<LongRun> {
    let n = v.get("n").and_then(whole).filter(|n| *n > 0)?;
    let steps: Vec<LongStep> = v
        .get("steps")
        .and_then(Value::as_array)
        .map(|rows| {
            rows.iter()
                .filter_map(|s| Some(LongStep { text: text(s, "text")?, done: flag(s, "done") }))
                .collect()
        })
        .unwrap_or_default();
    let counted = |key: &str, fallback: usize| v.get(key).and_then(whole).unwrap_or_else(|| u32::try_from(fallback).unwrap_or(0));
    let finished = steps.iter().filter(|s| s.done).count();
    Some(LongRun {
        n,
        repo: text(v, "repo")?,
        title: text(v, "title").unwrap_or_default(),
        url: text(v, "url").unwrap_or_default(),
        running: flag(v, "running"),
        paused: flag(v, "paused"),
        last: text(v, "last"),
        // Only a well-formed parent counts: it is what a run is matched to a task by.
        parent: text(v, "parent").filter(|p| valid_task_id(p)),
        is_private: flag(v, "private"),
        done: counted("done", finished),
        total: counted("total", steps.len()),
        steps,
    })
}

/// Reads `status --json`: one line, an array. Rows that are not runs are left out; anything else is None.
#[must_use]
pub fn parse_status(out: &str) -> Option<Vec<LongRun>> {
    let line = out.lines().rev().map(str::trim).find(|l| l.starts_with('['))?;
    let rows = serde_json::from_str::<Value>(line).ok()?;
    Some(rows.as_array()?.iter().filter_map(parse_run).collect())
}

/// The new issue's address and number: the first output line that is a GitHub issue address.
#[must_use]
pub fn parse_started(out: &str) -> Option<LongStarted> {
    out.lines().map(str::trim).find_map(|line| {
        let rest = line.strip_prefix("https://github.com/")?;
        if rest.contains(char::is_whitespace) || !rest.contains("/issues/") {
            return None;
        }
        let number = rest.rsplit('/').next()?.parse::<u32>().ok().filter(|n| *n > 0)?;
        Some(LongStarted { url: line.to_owned(), number })
    })
}

/// The run for this parent, when there is one.
#[must_use]
pub fn run_for<'a>(runs: &'a [LongRun], parent: &str) -> Option<&'a LongRun> {
    runs.iter().find(|r| r.parent.as_deref() == Some(parent))
}

/// The last non-empty line of a failed run, cut to something a person can read.
pub(super) fn last_line(out: &RunOut) -> String {
    let pick = |t: &str| t.lines().rev().map(str::trim).find(|l| !l.is_empty()).map(str::to_owned);
    pick(&out.stderr)
        .or_else(|| pick(&out.stdout))
        .unwrap_or_else(|| "it failed without a message".to_owned())
        .chars()
        .take(200)
        .collect()
}

// ---------------------------------------------------------------- the actions (runner injected)

/// The call for one verb, after the source check. An older kun, or none, is refused before anything runs.
pub(super) fn call_for(kun: &Path, verb: &[String], timeout: Duration) -> Result<Call, LongError> {
    let script = kun.join(SCRIPT);
    let source = std::fs::read_to_string(&script).map_err(|_| LongError::Older)?;
    if !source_is_new(&source) {
        return Err(LongError::Older);
    }
    let mut args = vec![script.display().to_string()];
    args.extend(verb.iter().cloned());
    Ok(Call { program: Program::Node, args, timeout })
}

fn words(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|p| (*p).to_owned()).collect()
}

/// The open runs. Never an error: an older kun is unavailable with no line, a failure with one.
pub async fn status_with<R: Runner>(runner: &R, kun: &Path) -> LongList {
    let call = match call_for(kun, &words(&["status", "--json"]), STATUS_TIMEOUT) {
        Ok(c) => c,
        Err(LongError::Older) => return LongList::unavailable(None),
        Err(e) => return LongList::unavailable(Some(e.to_string())),
    };
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => match parse_status(&out.stdout) {
            Some(runs) => LongList { available: true, runs, error: None },
            None => LongList::unavailable(Some("the long runs could not be read".to_owned())),
        },
        Ok(out) => LongList::unavailable(Some(last_line(&out))),
        Err(e) => LongList::unavailable(Some(e)),
    }
}
