use serde_json::Value;
use tauri::{AppHandle, Runtime, ipc::Invoke};

use super::{remote, types::SocialError, watch};
use crate::network::api::HttpApi;

fn kun() -> Result<HttpApi, SocialError> {
    HttpApi::from_process().map_err(|e| SocialError::Run(remote::api_message(&e)))
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

/// `social_config` — the products and channels, with which channel is wired for which product.
#[tauri::command]
async fn social_config() -> Result<Value, SocialError> {
    remote::config(&kun()?).await
}

/// `social_calendar` — the plan's slots with their state, for one brand or all.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_calendar(brand: Option<String>) -> Result<Value, SocialError> {
    remote::calendar(&kun()?, brand.as_deref()).await
}

/// `social_drafts` — the answered drafts.
#[tauri::command]
pub(super) async fn social_drafts() -> Result<Value, SocialError> {
    remote::drafts(&kun()?).await
}

/// `social_draft_read` — one draft by id: its status, and its copy once answered.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_draft_read(id: String) -> Result<Value, SocialError> {
    remote::draft_read(&kun()?, &id).await
}

/// `social_draft_request` — files a draft request.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_draft_request(body: Value) -> Result<Value, SocialError> {
    remote::draft_request(&kun()?, &body).await
}

/// `social_draft_refine` — files the next turn of a draft.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_draft_refine(body: Value) -> Result<Value, SocialError> {
    remote::draft_refine(&kun()?, &body).await
}

/// `social_media` — the brand's media library.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_media(brand: Option<String>, feature: Option<String>) -> Result<Value, SocialError> {
    remote::media(&kun()?, brand.as_deref(), feature.as_deref()).await
}

/// `social_queue` — the variants; with `all` also the sending and failed ones (their reason and link).
#[tauri::command]
pub(super) async fn social_queue(all: Option<bool>) -> Result<Value, SocialError> {
    remote::queue(&kun()?, all.unwrap_or(false)).await
}

/// `social_queue_watch` — `on` leases the Queue's two reads (`social_drafts` and `social_queue` with `all`): every 15 s, and
/// `social-queue://live` carries `{ drafts, queue }` (the raw answers) when they changed.
#[tauri::command]
async fn social_queue_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    watch::set(&app, on);
}

/// `social_queue_op` — one change to the queue: move (dates stay, posts move), edit the text, unschedule, remove.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_queue_op(body: Value) -> Result<Value, SocialError> {
    remote::queue_op(&kun()?, &body).await
}

/// `social_publish` — sends the post now.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_publish(body: Value) -> Result<Value, SocialError> {
    remote::publish(&kun()?, &body).await
}

/// `social_schedule` — queues the post for a moment (scheduling is the approval).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_schedule(body: Value) -> Result<Value, SocialError> {
    remote::schedule(&kun()?, &body).await
}

/// `social_review` — stages the post for someone else to approve; the answer holds the signed links.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_review(body: Value) -> Result<Value, SocialError> {
    remote::review(&kun()?, &body).await
}

/// `social_approve` — claims the draft on kun, then sends or schedules it (a partial send is an answer, not an error).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_approve(body: Value) -> Result<Value, SocialError> {
    remote::approve(&kun()?, &body).await
}

/// `social_dismiss` — rejects a draft with a reason, so it leaves the list.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_dismiss(body: Value) -> Result<Value, SocialError> {
    remote::dismiss(&kun()?, &body).await
}

/// `social_measure` — the ledger rows: brand, channel, text, status, when, reach.
#[tauri::command]
async fn social_measure() -> Result<Value, SocialError> {
    remote::measure(&kun()?).await
}

/// `social_ads` — every paid ad with its numbers (and kun's limits), for one brand or all.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_ads(brand: Option<String>) -> Result<Value, SocialError> {
    remote::ads(&kun()?, brand.as_deref()).await
}

/// `social_ads_op` — one change to an ad: add, enable, disable, budget or remove.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn social_ads_op(body: Value) -> Result<Value, SocialError> {
    remote::ads_op(&kun()?, &body).await
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        social_config,
        social_calendar,
        social_drafts,
        social_draft_read,
        social_draft_request,
        social_draft_refine,
        social_media,
        social_queue,
        social_queue_watch,
        social_queue_op,
        social_publish,
        social_schedule,
        social_review,
        social_approve,
        social_dismiss,
        social_measure,
        social_ads,
        social_ads_op
    ]
}
