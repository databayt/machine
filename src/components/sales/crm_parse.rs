use serde_json::Value;

use super::{
    crm::{VERBS, valid_job_key},
    crm_types::{
        CrmAdded, CrmChanged, CrmList, CrmMatch, CrmMember, CrmRecord, CrmStage, JobRequest,
        TeamJob, TeamJobLog, TeamJobs, Why,
    },
    parse::{list, opt_text, parse_json, text_of},
    valid_company_id,
};

fn why_of(v: &Value, key: &str) -> Option<Why> {
    let w = v.get(key).filter(|w| w.is_object())?;
    Some(Why { en: text_of(w, "en"), ar: text_of(w, "ar") })
}

fn flag(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn pair(v: &Value) -> Option<CrmMember> {
    let (id, name) = (text_of(v, "id"), text_of(v, "name"));
    (!id.is_empty()).then_some(CrmMember { id, name })
}

/// Reads `GET /crm`; a record whose id is not a UUID is dropped (nothing could act on it).
#[must_use]
pub fn parse_list(text: &str) -> CrmList {
    let Some(v) = parse_json(text) else { return CrmList::default() };
    CrmList {
        can_add: flag(&v, "canAdd"),
        can_own: flag(&v, "canOwn"),
        stages: list(&v, "stages")
            .iter()
            .filter_map(|s| opt_text(s, "id").map(|id| CrmStage { id, in_sub: flag(s, "inSub"), why: why_of(s, "why") }))
            .collect(),
        members: list(&v, "members").iter().filter_map(pair).collect(),
        records: list(&v, "records")
            .iter()
            .filter(|r| valid_company_id(&text_of(r, "id")))
            .map(|r| CrmRecord { id: text_of(r, "id"), name: text_of(r, "name"), stage: text_of(r, "stage"), owner_id: text_of(r, "ownerId"), owner: text_of(r, "owner"), line: text_of(r, "line") })
            .collect(),
        more: flag(&v, "more"),
    }
}

/// Reads `POST /crm/add`.
#[must_use]
pub fn parse_added(text: &str) -> CrmAdded {
    let Some(v) = parse_json(text) else { return CrmAdded { reason: Some("unreadable".to_owned()), ..CrmAdded::default() } };
    let ok = flag(&v, "ok");
    CrmAdded {
        ok,
        id: opt_text(&v, "id").filter(|_| ok),
        reason: if ok { None } else { Some(opt_text(&v, "reason").unwrap_or_else(|| "refused".to_owned())) },
        matches: list(&v, "matches").iter().filter_map(|m| opt_text(m, "id").map(|id| CrmMatch { id, name: text_of(m, "name"), stage: text_of(m, "stage") })).collect(),
    }
}

/// Reads `POST /crm/update` (and a job request, which answers the same way).
#[must_use]
pub fn parse_changed(text: &str) -> CrmChanged {
    let Some(v) = parse_json(text) else { return CrmChanged { ok: false, reason: Some("unreadable".to_owned()), why: None } };
    let ok = flag(&v, "ok");
    CrmChanged { ok, reason: if ok { None } else { Some(opt_text(&v, "reason").unwrap_or_else(|| "refused".to_owned())) }, why: why_of(&v, "why") }
}

/// The pushed log tail of one job: at most 40 lines of 200 characters; none when the field is missing or has no lines.
fn job_log(j: &Value) -> Option<TeamJobLog> {
    let l = j.get("log")?;
    let lines: Vec<String> = list(l, "lines").iter().filter_map(Value::as_str).map(|s| s.chars().take(200).collect()).collect();
    let skip = lines.len().saturating_sub(40);
    (!lines.is_empty()).then(|| TeamJobLog { path: text_of(l, "path"), at: text_of(l, "at"), lines: lines[skip..].to_vec() })
}

/// Reads `GET /jobs`; a job with an unknown verb keeps the rest of its verbs.
#[must_use]
pub fn parse_team_jobs(text: &str) -> TeamJobs {
    let Some(v) = parse_json(text) else { return TeamJobs::default() };
    let verbs = |j: &Value| list(j, "actions").iter().filter_map(Value::as_str).filter(|a| VERBS.contains(a)).map(str::to_owned).collect::<Vec<_>>();
    TeamJobs {
        jobs: list(&v, "jobs")
            .iter()
            .filter(|j| valid_job_key(&text_of(j, "key")))
            .map(|j| TeamJob { key: text_of(j, "key"), state: opt_text(j, "state").unwrap_or_else(|| "unknown".to_owned()), paused: flag(j, "paused"), last_ok: opt_text(j, "lastOk"), next: opt_text(j, "next"), actions: verbs(j), log: job_log(j) })
            .collect(),
        pushed_at: opt_text(&v, "pushedAt"),
        pending: list(&v, "pending")
            .iter()
            .filter(|p| valid_job_key(&text_of(p, "key")) && VERBS.contains(&text_of(p, "verb").as_str()))
            .map(|p| JobRequest { id: text_of(p, "id"), key: text_of(p, "key"), verb: text_of(p, "verb"), by: text_of(p, "by"), at: text_of(p, "at") })
            .collect(),
    }
}
