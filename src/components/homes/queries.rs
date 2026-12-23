//! `mkan.mjs list --json` read into a [`Board`]: every field defensively, jobs sorted with the red ones first.

use serde_json::Value;

use super::types::{Board, Home, Job, Photos, Posted, Posts, Queued};

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
}

fn count(v: &Value, key: &str) -> Option<u32> {
    v.get(key)
        .and_then(Value::as_u64)
        .map(|n| u32::try_from(n).unwrap_or(u32::MAX))
}

fn flag(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn rows<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key)
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default()
}

fn home(v: &Value) -> Option<Home> {
    Some(Home {
        code: text(v, "ref")?,
        state: text(v, "status").unwrap_or_default(),
        title: text(v, "title"),
        why: text(v, "why"),
        photos: count(v, "photos"),
        urls: rows(v, "urls")
            .iter()
            .filter_map(Value::as_str)
            .map(str::to_owned)
            .collect(),
        board: text(v, "board"),
    })
}

fn photos(v: &Value) -> Photos {
    Photos {
        live: count(v, "live").unwrap_or(0),
        waiting: count(v, "waiting").unwrap_or(0),
        running: flag(v, "running"),
        homes: rows(v, "last").iter().filter_map(home).collect(),
    }
}

fn queued(v: &Value) -> Option<Queued> {
    Some(Queued {
        code: text(v, "ref")?,
        state: text(v, "state").unwrap_or_default(),
        why: text(v, "why"),
    })
}

fn posted(v: &Value) -> Option<Posted> {
    Some(Posted {
        code: text(v, "ref")?,
        at: text(v, "at"),
        url: text(v, "url"),
        views: count(v, "views"),
    })
}

fn posts(v: &Value) -> Posts {
    Posts {
        per_day: count(v, "perDay").unwrap_or(0),
        posted: rows(v, "posted").iter().filter_map(posted).collect(),
        queue: rows(v, "queue").iter().filter_map(queued).collect(),
        failure: v.get("failure").and_then(queued),
    }
}

/// A job key as a person reads it: `hermes:mkan-tiktok-post` is "tiktok post".
fn name_of(key: &str) -> String {
    let last = key.rsplit(['/', ':']).next().unwrap_or(key);
    let stem = last.strip_suffix(".yml").unwrap_or(last);
    stem.strip_prefix("mkan-").unwrap_or(stem).replace('-', " ")
}

fn tone_of(state: &str, paused: bool) -> &'static str {
    if paused {
        return "none";
    }
    match state {
        "ok" => "ok",
        "red" => "fail",
        "warn" | "stale" | "running" => "run",
        _ => "none",
    }
}

fn job(v: &Value) -> Option<Job> {
    let key = text(v, "key")?;
    let paused = flag(v, "paused");
    let tone = tone_of(&text(v, "state").unwrap_or_default(), paused);
    let can = |a: &str| rows(v, "actions").iter().any(|x| x.as_str() == Some(a));
    Some(Job {
        name: name_of(&key),
        schedule: text(v, "schedule"),
        // Why it is red or amber; a healthy job says nothing.
        why: text(v, "why").filter(|_| matches!(tone, "fail" | "run")),
        tone: tone.to_owned(),
        paused,
        can_run: can("run"),
        can_pause: !paused && can("pause"),
        can_resume: paused,
        key,
    })
}

/// The reason a part failed, when it answered `{error}` or did not answer at all.
fn error_of(part: Option<&Value>) -> Option<String> {
    match part {
        Some(v) => text(v, "error"),
        None => Some("no answer".to_owned()),
    }
}

/// The whole list; `None` when the script printed none of the three parts.
#[must_use]
pub fn board(v: &Value) -> Option<Board> {
    let (p, t, j) = (v.get("photos"), v.get("posts"), v.get("jobs"));
    if p.is_none() && t.is_none() && j.is_none() {
        return None;
    }
    let (photos_error, posts_error) = (error_of(p), error_of(t));
    let mut jobs: Vec<Job> = j
        .and_then(Value::as_array)
        .map_or_else(Vec::new, |a| a.iter().filter_map(job).collect());
    let rank = |j: &Job| match j.tone.as_str() {
        "fail" => 0,
        "run" => 1,
        "ok" => 2,
        _ => 3,
    };
    jobs.sort_by(|a, b| rank(a).cmp(&rank(b)).then_with(|| a.name.cmp(&b.name)));
    Some(Board {
        photos: p.filter(|_| photos_error.is_none()).map(photos),
        posts: t.filter(|_| posts_error.is_none()).map(posts),
        jobs_error: match j {
            Some(v) if v.is_array() => None,
            other => error_of(other).or_else(|| Some("no answer".to_owned())),
        },
        jobs,
        photos_error,
        posts_error,
    })
}
