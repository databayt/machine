use tauri::{AppHandle, Runtime};

use super::{catalog, concierge, github, model::{self, ReadinessError}, state::{iso_now, recheck_seat}};

/// The step with this id, from kun's catalog on this computer.
pub(super) fn find_step(id: &str) -> Result<model::Step, ReadinessError> {
    if !catalog::valid_id(id) {
        return Err(ReadinessError::BadId(id.to_owned()));
    }
    let catalog = catalog::load(&crate::engine::kun_dir())?;
    catalog.steps.into_iter().find(|s| s.id == id).ok_or_else(|| ReadinessError::UnknownStep(id.to_owned()))
}

#[allow(clippy::needless_pass_by_value)] // used as `map_err(web_err)`
pub(super) fn web_err(e: crate::brainstorm::WebError) -> ReadinessError {
    ReadinessError::Other(e.to_string())
}

#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
pub(super) fn task_open<R: Runtime>(
    app: AppHandle<R>,
    step: String,
    task: Option<String>,
) -> Result<String, ReadinessError> {
    use concierge::{index_url, page_task_id, step_tasks, step_url};
    let step = find_step(&step)?;
    if !concierge::is_person_step(&step) {
        return Err(ReadinessError::Invalid("this step is not one a person does"));
    }
    let dir = crate::engine::kun_dir().join("scripts/web/tasks");
    // A named task must be one the step lists; no task means the step's own plain page.
    let (id, url, adapter) = if let Some(task) = task {
        if !crate::brainstorm::valid_task_id(&task) || !step_tasks(&step).contains(&task.as_str()) {
            return Err(ReadinessError::Invalid("this step does not list that page"));
        }
        let url = std::fs::read_to_string(dir.join("index.json"))
            .ok()
            .and_then(|t| index_url(&t, &task))
            .filter(|u| !u.is_empty())
            .or_else(|| step_url(&step).map(str::to_owned));
        let path = dir.join(format!("{task}.js"));
        let adapter = std::fs::metadata(&path)
            .ok()
            .filter(|m| m.len() <= 256 * 1024)
            .and_then(|_| std::fs::read_to_string(&path).ok())
            .unwrap_or_default();
        (task, url, adapter)
    } else {
        // Our own site's pages (a step to read) open inside the app too.
        let own = concierge::open_target(&step).filter(|t| t.starts_with("https://kun.databayt.org/"));
        (page_task_id(&step.id), step_url(&step).or(own).map(str::to_owned), String::new())
    };
    let url = url.ok_or(ReadinessError::Invalid("this page has no address yet"))?;
    crate::brainstorm::open_task_for(&app, &crate::brainstorm::TaskPage { id: id.clone(), url }, &adapter).map_err(web_err)?;
    Ok(id)
}

/// Keys a finished key task already stored this run, so a second poll never reads the page again.
static KEYS_TAKEN: std::sync::LazyLock<std::sync::Mutex<std::collections::HashSet<String>>> =
    std::sync::LazyLock::new(Default::default);

#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
pub(super) async fn task_poll<R: Runtime>(app: AppHandle<R>, task: String) -> Result<concierge::TaskStatus, ReadinessError> {
    use concierge::{TaskState, TaskStatus, key_provider, state_of};
    if !crate::brainstorm::valid_task_id(&task) {
        return Err(ReadinessError::Invalid("not a task id"));
    }
    let known = crate::brainstorm::known_seat_ids();
    let config_seat = crate::brainstorm::seats::config_seat(&task).filter(|s| known.iter().any(|k| k == s)).map(str::to_owned);
    let seen = crate::brainstorm::eval_task(&app, &task, crate::brainstorm::TASK_STATE_SCRIPT.to_owned()).await.map_err(web_err)?;
    let mut status = state_of(&seen);
    // The page's own words, whole: `state_of` clips them, and a config task's result is JSON.
    let mut raw = seen;
    match status.state {
        TaskState::NeedsInput => {
            // A config task is handed the compiled text for its seat; any other task gets nothing.
            let input = match &config_seat {
                Some(seat) => match crate::brainstorm::seats::kun_home().ok_or_else(|| "no home folder".to_owned()).and_then(|h| crate::brainstorm::seats::read_config_input(&h, seat, &known)) {
                    Ok(i) => serde_json::json!({ "text": i.text, "marker": i.marker, "projects": i.projects }),
                    Err(e) => return Ok(TaskStatus::new(TaskState::Error, e)),
                },
                // GitHub's page types the code `gh` is waiting on.
                None if task == github::TASK => github::device_code().map_or_else(|| serde_json::json!({}), |c| serde_json::json!({ "code": c })),
                None => serde_json::json!({}),
            };
            let after = crate::brainstorm::eval_task(&app, &task, crate::brainstorm::task_step_script(&input)).await.map_err(web_err)?;
            status = state_of(&after);
            raw = after;
        }
        TaskState::YourTurn => crate::brainstorm::bring_to_front(&app),
        _ => {}
    }
    if status.state == TaskState::Done
        && let Some(seat) = &config_seat
    {
        let detail = raw.get("detail").and_then(serde_json::Value::as_str).unwrap_or_default();
        let Some(parsed) = crate::brainstorm::seats::parse_config_detail(detail) else {
            return Ok(TaskStatus::new(TaskState::Error, "the setup page finished but its result could not be read"));
        };
        let (dir, now, seat_id) = (crate::brainstorm::seats::cache_dir(), iso_now(), seat.clone());
        let wrote = tokio::task::spawn_blocking({
            let parsed = parsed.clone();
            move || match dir {
                Some(d) => crate::brainstorm::seats::update(&d, &seat_id, |prev| crate::brainstorm::seats::merge_config(prev, &parsed, &now)).map(|_| ()),
                None => Err(std::io::Error::other("no home folder")),
            }
        })
        .await
        .map_err(|e| ReadinessError::Other(e.to_string()))?;
        if let Err(e) = wrote {
            return Ok(TaskStatus::new(TaskState::Error, format!("the result could not be saved: {e}")));
        }
        recheck_seat(seat);
        status.detail = concierge::config_summary(&parsed);
    }
    if status.state == TaskState::Done {
        if let Some(provider) = key_provider(&task) {
            let first = KEYS_TAKEN.lock().unwrap_or_else(std::sync::PoisonError::into_inner).insert(task.clone());
            if first {
                let key = crate::brainstorm::eval_task(&app, &task, concierge::KEY_SCRIPT.to_owned()).await.map_err(web_err)?;
                let saved = match key.as_str().map(str::trim).filter(|k| !k.is_empty()) {
                    Some(k) => crate::model::save_provider_key(provider.to_owned(), k.to_owned()).await,
                    None => Err("the page gave no key".to_owned()),
                };
                if let Err(e) = saved {
                    KEYS_TAKEN.lock().unwrap_or_else(std::sync::PoisonError::into_inner).remove(&task);
                    return Ok(TaskStatus::new(TaskState::Error, format!("the key could not be saved: {e}")));
                }
                status.stored = true;
            }
        }
        crate::brainstorm::close_task(&app, &task);
    }
    Ok(status)
}

pub(super) async fn task_input(step_id: String) -> Result<crate::brainstorm::seats::ConfigInput, ReadinessError> {
    let step = find_step(&step_id)?;
    let seat = concierge::step_tasks(&step)
        .into_iter()
        .find_map(crate::brainstorm::seats::config_seat)
        .map(str::to_owned)
        .ok_or(ReadinessError::Invalid("this step has no config page"))?;
    tokio::task::spawn_blocking(move || {
        let home = crate::brainstorm::seats::kun_home().ok_or_else(|| ReadinessError::Other("no home folder".to_owned()))?;
        crate::brainstorm::seats::read_config_input(&home, &seat, &crate::brainstorm::known_seat_ids()).map_err(ReadinessError::Other)
    })
    .await
    .map_err(|e| ReadinessError::Other(e.to_string()))?
}
