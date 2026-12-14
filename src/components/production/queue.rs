//! The Queue tab's rows, ready to draw: the films waiting on a person (kun's `video-jobs.mjs gates --json`, oldest first),
//! then the films whose next stage is open (the film list). The app never approves a gate: a gate row carries the
//! command a person runs, nothing more.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::list::FilmSummary;

/// One line of the queue. `kind` is `gate` (a person must approve `stage`), `series` (a daily series waits on its standing
/// approval: one row for all its films, `film` is the series key and no film opens from it) or `next` (`stage` is open for work).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "production/types.ts")]
pub struct QueueRow {
    pub film: String,
    pub title: String,
    pub kind: String,
    pub stage: String,
    /// Whole days a gate has waited; none for a `next` row.
    pub days: Option<u32>,
    /// When the gate opened, else the film's last update (ISO).
    pub since: String,
    /// The approve command to copy, ready to paste from any folder. Gate rows only.
    pub command: Option<String>,
    /// The gate's issue, as `owner/repo#N`.
    pub issue: Option<String>,
    pub issue_url: Option<String>,
}

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(str::to_owned)
}

/// `databayt/kun#188` is a link; anything else has none.
fn issue_url(issue: &str) -> Option<String> {
    let (repo, n) = issue.split_once('#')?;
    let (owner, name) = repo.split_once('/')?;
    let plain = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'));
    (plain(owner) && plain(name) && !n.is_empty() && n.chars().all(|c| c.is_ascii_digit())).then(|| format!("https://github.com/{repo}/issues/{n}"))
}

/// The command as a person can paste it: `<login>` filled when it is known, and kun's relative script path made
/// absolute by a `cd` into kun's checkout.
fn command_of(raw: &str, login: &str, kun: Option<&str>) -> String {
    let cmd = if login.is_empty() { raw.to_owned() } else { raw.replace("<login>", login) };
    match kun.filter(|k| !k.is_empty() && cmd.starts_with("node .")) {
        Some(k) if k.contains(|c: char| c.is_whitespace() || c == '\'') => format!("cd '{}' && {cmd}", k.replace('\'', r"'\''")),
        Some(k) => format!("cd {k} && {cmd}"),
        None => cmd,
    }
}

/// The gate rows of `video-jobs.mjs gates --json` (`{ gates: [...] }`, or the bare list), oldest first. With a `repo`, a
/// gate shows when its film is in `films` or its id starts with `<repo>-`.
#[must_use]
pub fn gate_rows(raw: &Value, films: &[FilmSummary], repo: &str, login: &str, kun: Option<&str>) -> Vec<QueueRow> {
    let list = raw.get("gates").unwrap_or(raw);
    let Some(items) = list.as_array() else { return Vec::new() };
    let mut rows: Vec<QueueRow> = items
        .iter()
        .filter_map(|g| {
            let film = text(g, "id")?;
            let own = repo.is_empty() || films.iter().any(|f| f.id == film) || film.starts_with(&format!("{repo}-"));
            if !own {
                return None;
            }
            let issue = text(g, "issue");
            // kun groups the films of a daily series that wait on one standing approval into one row, with its own sentence.
            let series = g.get("series").and_then(Value::as_bool).unwrap_or(false);
            let title = if series { text(g, "text") } else { films.iter().find(|f| f.id == film).map(|f| f.title.clone()) };
            Some(QueueRow {
                title: title.unwrap_or_else(|| film.clone()),
                kind: if series { "series" } else { "gate" }.to_owned(),
                stage: text(g, "gate").unwrap_or_default(),
                days: g.get("days").and_then(Value::as_u64).and_then(|d| u32::try_from(d).ok()),
                since: text(g, "since").unwrap_or_default(),
                command: text(g, "command").map(|c| command_of(&c, login, kun)),
                issue_url: issue.as_deref().and_then(issue_url),
                issue,
                film,
            })
        })
        .collect();
    // ISO times sort as text; a gate with no time goes last.
    rows.sort_by(|a, b| match (a.since.is_empty(), b.since.is_empty()) {
        (false, false) => a.since.cmp(&b.since),
        (a_empty, b_empty) => a_empty.cmp(&b_empty),
    });
    rows
}

/// The whole queue: the gates, then every film with a next stage that is not already waiting at a gate (the list's order).
#[must_use]
pub fn queue_rows(gates: Option<&Value>, films: &[FilmSummary], repo: &str, login: &str, kun: Option<&str>) -> Vec<QueueRow> {
    let mut rows = gates.map(|g| gate_rows(g, films, repo, login, kun)).unwrap_or_default();
    let waiting: Vec<String> = rows.iter().map(|r| r.film.clone()).collect();
    rows.extend(films.iter().filter(|f| !waiting.contains(&f.id)).filter_map(|f| {
        let next = f.next.as_deref().filter(|n| !n.trim().is_empty())?;
        Some(QueueRow {
            film: f.id.clone(),
            title: f.title.clone(),
            kind: "next".to_owned(),
            stage: next.to_owned(),
            days: None,
            since: f.updated.clone(),
            command: None,
            issue: None,
            issue_url: None,
        })
    }));
    rows
}
