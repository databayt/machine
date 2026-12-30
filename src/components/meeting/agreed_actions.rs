//! The commands of the agreed tasks. Claude proposes, the person approves the list, and only then is an issue opened, through
//! kun's one door for issues. Nothing leaves a private department.

use serde_json::json;

use super::{
    MeetError, agreed,
    agreed_plan::{Choices, KINDS, PRIORITIES, TITLE_MAX, plan},
    agreed_types::{AgreedPlan, AgreedTask, JoinTask, Joined, SubChoice},
    transcript_save::{class_now, may_save},
};
use crate::ending::{self, EndingError, Filed};

/// On an issue only a person works on: Kun's sprint loop never picks it.
const BY_HAND: &str = "needs:human";

async fn allowed() -> Result<(), MeetError> {
    let own = tokio::task::spawn_blocking(|| may_save(class_now())).await.unwrap_or(false);
    own.then_some(()).ok_or(MeetError::Private)
}

/// The subs of every department. What must stay private is the meeting, and [`allowed`] answers for that; a department that
/// keeps private data, such as tech, still takes tasks: the issue says only the title the person approved.
fn subs() -> Vec<SubChoice> {
    subs_in(&crate::engine::kun_dir())
}

/// [`subs`] of the kun checkout at `kun`.
fn subs_in(kun: &std::path::Path) -> Vec<SubChoice> {
    crate::pack::departments_in(kun)
        .into_iter()
        .filter_map(|d| crate::pack::meta_in(kun, &d).ok().map(|m| (d, m)))
        .flat_map(|(d, m)| {
            m.subs.into_iter().map(move |s| SubChoice {
                path: format!("{d}.{}", s.name),
                title_ar: s.title_ar.unwrap_or_else(|| s.title.clone()),
                name: s.name,
                title: s.title,
            })
        })
        .collect()
}

fn choices() -> Choices {
    let team = std::fs::read_to_string(crate::engine::kun_dir().join("departments/team.json")).unwrap_or_default();
    Choices {
        repos: crate::repos::local_dirs().iter().filter_map(|d| d.file_name()).map(|n| n.to_string_lossy().into_owned()).collect(),
        subs: subs(),
        owners: ending::owners_of(&team),
        me: crate::settings::load().map(|s| s.login).unwrap_or_default(),
    }
}

/// The computer that runs the sprint loop keeps the sprint file; on any other a change to it would stay behind.
fn keeps_sprint() -> bool {
    dirs::home_dir().is_some_and(|h| h.join(".claude/state/sub-tick/status.json").is_file())
}

/// `agreed_open` — how many tasks of the note have no issue yet; 0 in a private department.
#[tauri::command]
pub(super) async fn agreed_open(body: String) -> usize {
    let n = agreed::open(&body).len();
    if n > 0 && allowed().await.is_ok() { n } else { 0 }
}

/// `agreed_plan` — those tasks with where each would be filed, and what the person may choose instead. Nothing is filed.
#[tauri::command]
pub(super) async fn agreed_plan(body: String) -> Result<AgreedPlan, MeetError> {
    allowed().await?;
    let tasks = agreed::open(&body);
    let c = tokio::task::spawn_blocking(choices).await.map_err(|e| EndingError::Failed(e.to_string()))?;
    let tasks = if tasks.is_empty() { Vec::new() } else { plan(&tasks, &c).await };
    Ok(AgreedPlan { tasks, repos: c.repos, subs: c.subs, owners: c.owners, can_join: keeps_sprint() })
}

/// The issue script's arguments. The title is all the issue says: the words of the meeting stay in the note. Pure.
pub(super) fn args(t: &AgreedTask, note: &str, by_hand: bool) -> Result<Vec<String>, MeetError> {
    let title = t.title.split_whitespace().collect::<Vec<_>>().join(" ");
    let word = |s: &str| !s.is_empty() && !s.starts_with('-') && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'));
    if title.is_empty() || title.chars().count() > TITLE_MAX {
        return Err(MeetError::Invalid("the issue needs a title of at most 200 characters"));
    }
    if !crate::pack::valid_name(&t.repo) || !word(&t.sub) || !word(&t.owner) || !KINDS.contains(&t.kind.as_str()) || !PRIORITIES.contains(&t.priority.as_str()) {
        return Err(MeetError::Invalid("choose a repo, a department and a person for the issue"));
    }
    // The same task of the same note is the same issue, however often it is sent.
    let key = format!("meeting-{}", &crate::notes::store::hash_hex(format!("{note}\n{}", t.line).as_bytes())[..16]);
    let body = format!("## Outcome\n{title}\n\n## Acceptance\n- [ ] {title}\n\nAgreed in a meeting, filed from its note in the Kun app.");
    let mut out: Vec<String> = [
        "--repo", &t.repo, "--title", &title, "--type", &t.kind, "--dept", &t.sub, "--priority", &t.priority, "--for", &t.owner, "--key", &key, "--body", &body, "--guard", "--json",
    ]
    .map(str::to_owned)
    .to_vec();
    if by_hand {
        out.extend(["--label", BY_HAND].map(str::to_owned));
    }
    Ok(out)
}

/// `agreed_file` — opens the issue of one task the person approved. `note` is the note's path; `by_hand` keeps Kun's sprint
/// loop away from it.
#[tauri::command]
pub(super) async fn agreed_file(task: AgreedTask, note: String, by_hand: bool) -> Result<Filed, MeetError> {
    allowed().await?;
    Ok(ending::file_issue(args(&task, &note, by_hand)?).await?)
}

/// `agreed_mark` — the note with the issue's address after the task's line; `null` when the line is gone.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // tauri hands the arguments over by value
pub(super) fn agreed_mark(existing: String, line: String, url: String) -> Option<String> {
    agreed::mark(&existing, &line, &url)
}

/// `https://github.com/databayt/kun/issues/4` as `kun#4`. Pure.
pub(super) fn short(url: &str) -> Option<String> {
    let (repo, n) = url.strip_prefix("https://github.com/databayt/")?.split_once("/issues/")?;
    (crate::pack::valid_name(repo) && !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())).then(|| format!("{repo}#{n}"))
}

/// The sprint script's answer. Pure.
pub(super) fn joined(stdout: &str) -> Option<Joined> {
    let v: serde_json::Value = serde_json::from_str(stdout.trim()).ok()?;
    Some(Joined {
        added: u32::try_from(v["added"].as_array()?.len()).ok()?,
        skipped: v["skipped"].as_array()?.iter().map(|s| format!("{}: {}", s["issue"].as_str().unwrap_or_default(), s["reason"].as_str().unwrap_or_default())).collect(),
    })
}

/// `agreed_join` — puts filed tasks into the running sprint of their sub-departments.
#[tauri::command]
pub(super) async fn agreed_join(tasks: Vec<JoinTask>, by_hand: bool) -> Result<Joined, MeetError> {
    allowed().await?;
    if !keeps_sprint() {
        return Err(MeetError::Invalid("the sprint is kept on another computer"));
    }
    let subs = tokio::task::spawn_blocking(subs).await.map_err(|e| EndingError::Failed(e.to_string()))?;
    let rows: Vec<_> = tasks
        .iter()
        .filter_map(|j| {
            let sub = subs.iter().find(|s| s.name == j.task.sub)?;
            // The ledger's rate for the kind (kun/.claude/issues.json).
            let points = match j.task.kind.as_str() {
                "feature" => 3,
                "bug" | "refactor" => 2,
                _ => 1,
            };
            Some(json!({ "sub": sub.path, "issue": short(&j.url)?, "title": j.task.title, "owner": j.task.owner, "points": points, "priority": j.task.priority, "human": by_hand }))
        })
        .collect();
    let file = std::env::temp_dir().join(format!("kun-meeting-sprint-{}.json", std::process::id()));
    std::fs::write(&file, serde_json::Value::from(rows).to_string()).map_err(|e| EndingError::Failed(e.to_string()))?;
    let args = ["join", "--from-json", &file.to_string_lossy(), "--json"].map(str::to_owned).to_vec();
    let out = ending::script(".claude/scripts/sprint-gen.mjs", args).await;
    let _ = std::fs::remove_file(&file);
    Ok(joined(&out?).ok_or_else(|| EndingError::Failed("the sprint script gave no answer".to_owned()))?)
}

#[cfg(test)]
#[path = "agreed_actions_test.rs"]
mod tests;
