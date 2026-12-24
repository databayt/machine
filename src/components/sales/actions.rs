use tauri::{AppHandle, Runtime, ipc::Invoke};

use super::{
    config::{APPROVE_TIMEOUT, MAX_TEXT, SCRIPT_TIMEOUT},
    crm,
    doors_cmd,
    edit_cmd,
    funding,
    lanes_cmd,
    line_cmd,
    new_cmd,
    out_cmd,
    parse::bad,
    queries::{
        client, companies_where, hogwarts_dir, open_companies, read_state, twenty_get, twenty_key,
    },
    remote,
    scorecard::scored,
    scripts::{
        approve_args, checkout, failure_line, log_args, newest_draft, or_failure, parse_log,
        parse_render, render_args, run_pnpm, tail,
    },
    types::{Approved, Company, Draft, Logged, Me, Opened, Rendered, SalesError, SalesState},
    validation::{ids_filters, phone_digits, valid_company_id, wa_url_text},
    watch,
    words_cmd,
};
use crate::{network::api::HttpApi, profile};

/// Whether this computer has no sales files of its own, so kun answers instead.
pub(super) fn remote() -> bool {
    dirs::home_dir().is_none_or(|h| remote::is_remote(&hogwarts_dir(&h)))
}

pub(super) fn kun() -> Result<HttpApi, SalesError> {
    HttpApi::from_process().map_err(|e| SalesError::Run(remote::api_message(&e)))
}

/// The current profile's login.
pub(super) fn login() -> Result<String, SalesError> {
    Ok(profile::current().map_err(|e| SalesError::Run(e.to_string()))?.profile.login)
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

/// `sales_state` — today, the wave proposals with their messages, and the funnel numbers.
#[tauri::command]
pub(super) async fn sales_state() -> Result<SalesState, SalesError> {
    if remote() {
        return remote::state(&kun()?).await;
    }
    Ok(dirs::home_dir().map(|h| read_state(&h.join(".claude"), &hogwarts_dir(&h))).unwrap_or_default())
}

/// `sales_watch` — `on` leases `sales_state`: it is read every minute and `sales://live` carries it when it changed.
#[tauri::command]
async fn sales_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    watch::state(&app, on);
}

/// `sales_me` — the person's login and whether the sales files are kun's (a teammate): "Mine" defaults on for teammates.
#[tauri::command]
async fn sales_me() -> Result<Me, SalesError> {
    Ok(me_of(login()?, remote()))
}
/// `Me` for a profile login: the person's, the one kun answers under (also for an aliased computer).
pub(super) fn me_of(login: String, teammate: bool) -> Me { Me { login, teammate } }

/// `sales_names` — the names (and stages) of the given companies, read from Twenty now; nothing is stored.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_names(ids: Vec<String>) -> Result<Vec<Company>, SalesError> {
    if remote() {
        return remote::names(&kun()?, &ids).await;
    }
    let mut out = Vec::new();
    for filter in ids_filters(&ids) {
        out.extend(companies_where(&filter).await?);
    }
    Ok(out)
}

/// `sales_pipeline` — the open companies (not cold, not lost) with their stage, read from Twenty now.
#[tauri::command]
async fn sales_pipeline() -> Result<Vec<Company>, SalesError> {
    open_companies().await
}

/// `sales_open_whatsapp` — renders the school's next wave message, finds the phone in Twenty at this click and opens
/// `wa.me/<digits>` (with `?text=` when the wave is approved for it). The number is not returned or kept; sending stays the person's act.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_open_whatsapp(company_id: String) -> Result<Opened, SalesError> {
    if !valid_company_id(&company_id) {
        return Err(bad("not a company id"));
    }
    if remote() {
        // No wave text without the Mac's files: the phone comes from kun and the chat opens bare.
        let url = remote::whatsapp_url(&remote::phone(&kun()?, &company_id).await?)?;
        crate::model::providers::open_url(&url).map_err(SalesError::Run)?;
        return Ok(Opened { with_text: false, wave: None, touch: None, render_error: Some("the message text comes from the Mac; the chat opened empty".to_owned()) });
    }
    // A render that fails must not stop a warm school's chat from opening: the chat opens bare and says why.
    let (rendered, render_error) = match render_for(&company_id).await {
        Ok(r) => (r, None),
        Err(e) => (Rendered::default(), Some(e.to_string())),
    };
    let text = rendered.text.as_deref().filter(|t| t.chars().count() <= MAX_TEXT);
    let too_long = rendered.text.is_some() && text.is_none();
    let phone = twenty_get(&client()?, &twenty_key()?, &format!("companies/{company_id}")).await?;
    let url = wa_url_text(&phone_digits(&phone), text).ok_or_else(|| bad("this school has no phone in the CRM"))?;
    crate::model::providers::open_url(&url).map_err(SalesError::Run)?;
    Ok(Opened {
        with_text: text.is_some(),
        wave: rendered.wave.filter(|_| text.is_some()),
        touch: rendered.touch.filter(|_| text.is_some()),
        render_error: render_error.or_else(|| too_long.then(|| "the message is too long to put in a link; copy it from the draft".to_owned())),
    })
}

async fn render_for(company_id: &str) -> Result<Rendered, SalesError> {
    let (home, hogwarts) = checkout("render")?;
    let args = render_args(&hogwarts, company_id)?;
    let ran = run_pnpm(&home, &hogwarts, args, SCRIPT_TIMEOUT).await?;
    or_failure(parse_render(&ran.stdout), &ran)
}

/// `sales_render` — what the approved wave would send this school (its text and touch), or "not approved".
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_render(company_id: String) -> Result<Rendered, SalesError> {
    if remote() {
        return Err(SalesError::Run("the message text is rendered on the Mac".to_owned()));
    }
    render_for(&company_id).await
}

/// `sales_log` — records one touch (`sent`, `replied`, `paid` or `note`) as this machine's login by running the hogwarts script.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_log(company_id: String, kind: String, note: Option<String>, wave: Option<String>, touch: Option<u32>) -> Result<Logged, SalesError> {
    if remote() {
        return remote::log(&kun()?, &company_id, &kind, note.as_deref(), touch).await;
    }
    let (home, hogwarts) = checkout("log")?;
    let args = log_args(&hogwarts, &company_id, &kind, &login()?, note.as_deref(), wave.as_deref(), touch)?;
    let ran = run_pnpm(&home, &hogwarts, args, SCRIPT_TIMEOUT).await?;
    or_failure(parse_log(&ran.stdout), &ran)
}

/// `sales_draft` — the newest saved draft for a school, read-only; none when there is none.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn sales_draft(company_id: String) -> Result<Option<Draft>, SalesError> {
    if !valid_company_id(&company_id) {
        return Err(bad("not a company id"));
    }
    if remote() {
        return Ok(None);
    }
    let home = dirs::home_dir().ok_or_else(|| SalesError::Run("could not find the home folder".to_owned()))?;
    Ok(newest_draft(&hogwarts_dir(&home).join("scripts/crm/.data/drafts"), &company_id))
}

/// `sales_approve` — approves a wave as this machine's login by running the hogwarts script; resolves with what it printed.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_approve(wave: String) -> Result<Approved, SalesError> {
    if remote() {
        return remote::approve(&kun()?, &wave).await;
    }
    let (home, hogwarts) = checkout("next-wave")?;
    let args = approve_args(&hogwarts, &wave, &login()?)?;
    let ran = run_pnpm(&home, &hogwarts, args, APPROVE_TIMEOUT).await?;
    if ran.ok {
        return Ok(Approved { stdout: tail(&ran.stdout, 2000) });
    }
    Err(SalesError::Run(failure_line(&ran)))
}

/// `sales_funding` — the Funding & Programs board: Twenty's programs merged with the newest wave (this Mac holds the
/// Databayt key), or kun's answer for the same shape on a teammate's machine.
#[tauri::command]
pub(super) async fn sales_funding() -> Result<funding::FundingState, SalesError> {
    let state = if funding::has_key() { funding::local_state().await? } else { remote::funding(&kun()?).await? };
    Ok(scored(state))
}

/// `sales_funding_watch` — the same for `sales_funding`: `sales-funding://live`.
#[tauri::command]
async fn sales_funding_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    watch::funding(&app, on);
}

/// `sales_funding_status` — moves one program to PREPARING, SUBMITTED, INTERVIEW, ACCEPTED, REJECTED or CLAIMED.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_funding_status(id: String, status: String, note: Option<String>) -> Result<(), SalesError> {
    funding::check_change(&id, &status, note.as_deref())?;
    if funding::has_key() {
        return funding::local_set_status(&id, &status, note.as_deref()).await;
    }
    remote::funding_status(&kun()?, &id, &status, note.as_deref()).await
}

/// `sales_open_url` — opens a program's web link in the system browser; nothing else is opened.
/// Async so the process it spawns never runs on the main thread.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn sales_open_url(url: String) -> Result<(), SalesError> {
    funding::check_open_url(&url)?;
    crate::model::providers::open_url(&url).map_err(SalesError::Run)
}

// --- the CRM board and the team's jobs: kun's routes on every machine, the owner's Mac included ---

/// `sales_crm_list` — one board: the sub's stages and records (at most 50), or with `q` a search of the name over every stage.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_crm_list(repo: String, sub: String, q: Option<String>) -> Result<crm::CrmList, SalesError> {
    remote::crm_list(&kun()?, &repo, &sub, q.as_deref()).await
}

/// `sales_crm_add` — a new record; a duplicate comes back as data with its matches and nothing is created.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_crm_add(repo: String, sub: String, name: String, phone: Option<String>, city: Option<String>, confirm: bool) -> Result<crm::CrmAdded, SalesError> {
    remote::crm_add(&kun()?, &repo, &sub, &name, phone.as_deref(), city.as_deref(), confirm).await
}

/// `sales_crm_update` — one change to a record (`stage`, `owner_id` or `phone`, exactly one). A guarded stage answers `confirm`
/// with its why until it is sent again with `confirm: true`; a hogwarts PAID answers `use_paid`. Both are answers, not errors.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_crm_update(repo: String, sub: String, id: String, stage: Option<String>, owner_id: Option<String>, phone: Option<String>, confirm: Option<bool>) -> Result<crm::CrmChanged, SalesError> {
    let change = crm::Change::of(stage.as_deref(), owner_id.as_deref(), phone.as_deref())?;
    remote::crm_update(&kun()?, &repo, &sub, &id, &change, confirm.unwrap_or(false)).await
}

/// `sales_crm_note` — a note on a record.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_crm_note(repo: String, sub: String, id: String, note: String) -> Result<(), SalesError> {
    remote::crm_note(&kun()?, &repo, &sub, &id, &note).await
}

/// `sales_crm_whatsapp` — reads the phone at this click and opens `wa.me/<digits>`; nothing of the number is returned.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_crm_whatsapp(repo: String, sub: String, id: String) -> Result<(), SalesError> {
    let url = remote::whatsapp_url(&remote::crm_phone(&kun()?, &repo, &sub, &id).await?)?;
    crate::model::providers::open_url(&url).map_err(SalesError::Run)
}

/// `sales_jobs_list` — the team's jobs as the Mac last pushed them, with the requests still waiting for it.
#[tauri::command]
pub(super) async fn sales_jobs_list() -> Result<crm::TeamJobs, SalesError> {
    remote::team_jobs(&kun()?).await
}

/// `sales_jobs_watch` — the same for `sales_jobs_list`: `sales-jobs://live`.
#[tauri::command]
async fn sales_jobs_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    watch::jobs(&app, on);
}

/// `sales_jobs_ask` — asks the Mac to `run`, `pause` or `resume` a job; a job that wants a yes answers `confirm` with its why.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn sales_jobs_ask(key: String, verb: String, confirm: Option<bool>) -> Result<crm::CrmChanged, SalesError> {
    remote::team_job_ask(&kun()?, &key, &verb, confirm.unwrap_or(false)).await
}

/// `sales_mkan` — one Mkan feed (`funnel`, `viewings` or `brokers`) as kun passes it on; masked at the source.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_mkan(view: String) -> Result<serde_json::Value, SalesError> {
    remote::mkan_feed(&kun()?, &view).await
}

/// `sales_mkan_watch` — the same for `sales_mkan`, one producer per feed: `sales-mkan/<view>://live`.
#[tauri::command]
async fn sales_mkan_watch<R: Runtime>(app: AppHandle<R>, on: bool, view: String) {
    watch::mkan(&app, on, view);
}

/// `sales_crm_watch` — the same for `sales_crm_list` without a search, one producer per board: the name is
/// `liveKey("sales-crm", repo, sub)` (see `ttl::live::key`), so a board's own event never carries another's records.
#[tauri::command]
async fn sales_crm_watch<R: Runtime>(app: AppHandle<R>, on: bool, repo: String, sub: String) {
    watch::crm(&app, on, repo, sub);
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![sales_state, sales_watch, sales_me, sales_names, sales_pipeline, sales_open_whatsapp, sales_render, sales_log, sales_draft, sales_approve, edit_cmd::sales_edit_message, sales_funding, sales_funding_watch, sales_funding_status, sales_open_url, sales_crm_list, sales_crm_watch, sales_crm_add, sales_crm_update, sales_crm_note, sales_crm_whatsapp, sales_jobs_list, sales_jobs_watch, sales_jobs_ask, sales_mkan, sales_mkan_watch, line_cmd::sales_line, line_cmd::sales_line_act, line_cmd::sales_line_watch, line_cmd::sales_chats, line_cmd::sales_chats_watch, line_cmd::sales_chat_messages, line_cmd::sales_chat_act, doors_cmd::sales_doors, doors_cmd::sales_door_answer, lanes_cmd::sales_lanes, out_cmd::sales_out, new_cmd::sales_new, words_cmd::sales_funnel_text, words_cmd::sales_openers, words_cmd::sales_suggestions, words_cmd::sales_suggest, words_cmd::sales_suggest_decide, words_cmd::sales_suggest_remove, super::opening_cmd::sales_opening, super::opening_cmd::sales_opening_save, super::runner_cmd::sales_runner, super::runner_cmd::sales_runner_set, super::email_queue_cmd::sales_email_queue, super::email_queue_cmd::sales_email_save, super::email_queue_cmd::sales_email_hold, super::email_queue_cmd::sales_email_release, super::email_queue_cmd::sales_email_top]
}
