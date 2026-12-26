use tauri::{Runtime, ipc::Invoke};

use super::{
    asker::WebAsker,
    bus,
    config::{BEAT_EVERY, PRIVATE_IMAGE},
    files::{listing, now_ms, sub},
    panel::{PANEL_MAX, Who, ask_all},
    queries::door_dir,
    types::{Alive, DoorStatus},
};

/// `door_status` — whether the door is open (its heartbeat is fresh) and what is waiting.
#[tauri::command]
async fn door_status() -> DoorStatus {
    tokio::task::spawn_blocking(|| {
        let Some(dir) = door_dir() else {
            return DoorStatus { open: false, dir: String::new(), waiting: 0, working: 0 };
        };
        let at = std::fs::read_to_string(sub(&dir, "alive")).ok().and_then(|t| serde_json::from_str::<Alive>(&t).ok()).map_or(0, |a| a.at);
        let fresh = now_ms().saturating_sub(at) < 3 * u64::try_from(BEAT_EVERY.as_millis()).unwrap_or(10_000);
        DoorStatus {
            open: fresh,
            dir: dir.display().to_string(),
            waiting: u32::try_from(listing(&dir, "in").len()).unwrap_or(u32::MAX),
            working: u32::try_from(listing(&dir, "work").len()).unwrap_or(u32::MAX),
        }
    })
    .await
    .unwrap_or(DoorStatus { open: false, dir: String::new(), waiting: 0, working: 0 })
}

/// `bus_image` — a picture for the person's own /image: `seat` (none = the first that can draw here) and
/// `ratio` are checked against kun's lists; refused when the department's data class is private or `private` is true (the message cites a CRM record). One picture at a time; no
/// `bus://result`. `repo` is accepted for the chat's sake and not used.
#[tauri::command]
#[allow(clippy::too_many_arguments, unused_variables)]
pub(super) async fn bus_image(job_id: String, prompt: String, seat: Option<String>, ratio: Option<String>, department: Option<String>, repo: Option<String>, private: Option<bool>) -> bus::BusImage {
    let seat_name = seat.clone().filter(|s| !s.is_empty()).unwrap_or_else(|| bus::IMAGE_SEATS[0].to_owned());
    let no = |why: String| bus::BusImage { ok: false, file: None, seat: seat_name.clone(), error: Some(why) };
    // A message that cites a CRM record (client data) never goes to a picture seat, whatever the department.
    if private == Some(true) {
        return no(PRIVATE_IMAGE.to_owned());
    }
    // The same class function `ask` uses: a private department's words stay out of a picture seat.
    let dept = tokio::task::spawn_blocking(move || {
        let settings = crate::settings::load().map_err(|e| e.to_string())?;
        let resolved = crate::profile::current().map_err(|e| e.to_string())?;
        Ok::<_, String>(crate::chat::department_for(&resolved.profile, &settings.department, department.as_deref()))
    })
    .await;
    let dept = match dept {
        Ok(Ok(d)) => d,
        Ok(Err(e)) => return no(e),
        Err(e) => return no(e.to_string()),
    };
    match crate::chat::run_class_in(&dept, None, false).await {
        Ok(crate::pack::DataClass::Private) => return no("refused: this department works on private data, so it never goes to a picture seat".to_owned()),
        Ok(_) => {}
        Err(e) => return no(e.to_string()),
    }
    bus::global().person_image(&WebAsker, &job_id, &prompt, seat.as_deref(), ratio.as_deref()).await
}

/// `panel` — one question to several agents and chat sites at once, read only (see `panel.rs`). The chat's `stop` ends it.
#[tauri::command]
async fn panel(job_id: String, prompt: String, targets: Vec<String>, repo: Option<String>, department: Option<String>, private: Option<bool>) -> Result<Vec<bus::PanelAnswer>, String> {
    if !crate::chat::valid_job_id(&job_id) {
        return Err("job id is invalid".to_owned());
    }
    if prompt.trim().is_empty() || prompt.len() > crate::brainstorm::MAX_PROMPT_BYTES {
        return Err("the question is empty or too long".to_owned());
    }
    let who: Vec<Who> = targets.iter().filter_map(|t| Who::parse(t)).collect();
    if who.len() != targets.len() || who.is_empty() || who.len() > PANEL_MAX {
        return Err(format!("name one to {PANEL_MAX} agents"));
    }
    let record = crate::chat::chat_record(&job_id, repo.filter(|r| !r.is_empty()), department.as_deref(), private == Some(true)).await.map_err(|e| e.to_string())?;
    let (tx, mut rx) = tokio::sync::oneshot::channel();
    let _running = crate::chat::register(&job_id, tx).map_err(|e| e.to_string())?;
    let bus = bus::global();
    let guard = bus.register(record).ok_or_else(|| "could not make a token for the run".to_owned())?;
    tokio::select! {
        answers = ask_all(bus, &WebAsker, guard.token(), &job_id, &prompt, &who) => Ok(answers),
        _ = &mut rx => Err("stopped".to_owned()),
    }
}

/// `bus_stop` — cancels the person's picture. True when it was being made.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn bus_stop(job_id: String) -> bool {
    bus::global().stop_picture(&job_id)
}

/// `bus_picture` — a picture the bus made, as a `data:` URL. Only a png, jpg or webp inside
/// `<machine dir>/bus/image`, at most 12 MB; anything else is `None`.
#[tauri::command]
async fn bus_picture(path: String) -> Option<String> {
    tokio::task::spawn_blocking(move || {
        let root = bus::Runner::image_root(&WebAsker)?;
        bus::picture_data_url(&root, &path)
    })
    .await
    .ok()
    .flatten()
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![door_status, bus_image, bus_stop, bus_picture, panel]
}
