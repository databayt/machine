//! sales — the Queue screen's five commands, each one run of `scripts/funnel/email-queue.ts` on the Mac that sends.
//! Nothing here sends: the clock does.

use std::path::{Path, PathBuf};

use super::{
    actions::{login, remote},
    config::SCRIPT_TIMEOUT,
    email_queue::{EmailQueue, EmailQueueRow, list_args, move_args, parse_list, parse_row, save_args},
    queries::hogwarts_dir,
    scripts::{checkout, or_failure, run_pnpm},
    types::SalesError,
};

const AWAY: &str = "the queue is on the Mac that sends";

/// The checkout to run in; `None` on a computer that is not the one that sends.
fn here() -> Result<Option<(PathBuf, PathBuf)>, SalesError> {
    let funnel = dirs::home_dir().is_some_and(|h| hogwarts_dir(&h).join("scripts/funnel").is_dir());
    if remote() || !funnel {
        return Ok(None);
    }
    checkout("email-queue")
        .map(Some)
        .map_err(|_| SalesError::Run("the hogwarts checkout has no email-queue script yet".to_owned()))
}

fn sender() -> Result<(PathBuf, PathBuf), SalesError> {
    here()?.ok_or_else(|| SalesError::Run(AWAY.to_owned()))
}

async fn row_of(home: &Path, hogwarts: &Path, args: Vec<String>) -> Result<EmailQueueRow, SalesError> {
    let ran = run_pnpm(home, hogwarts, args, SCRIPT_TIMEOUT).await?;
    or_failure(parse_row(&ran.stdout), &ran)
}

async fn moved(verb: &str, id: &str) -> Result<EmailQueueRow, SalesError> {
    let (home, hogwarts) = sender()?;
    let args = move_args(&hogwarts, verb, id, &login()?)?;
    row_of(&home, &hogwarts, args).await
}

/// `sales_email_queue` — every email waiting, held and sent; `away` on any computer but the sending one.
#[tauri::command]
pub(super) async fn sales_email_queue() -> Result<EmailQueue, SalesError> {
    let Some((home, hogwarts)) = here()? else {
        return Ok(EmailQueue { away: true, ..EmailQueue::default() });
    };
    let ran = run_pnpm(&home, &hogwarts, list_args(&hogwarts), SCRIPT_TIMEOUT).await?;
    or_failure(parse_list(&ran.stdout), &ran)
}

/// `sales_email_save` — a person's new subject and body for one email.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_email_save(id: String, subject: String, body: String) -> Result<EmailQueueRow, SalesError> {
    let (home, hogwarts) = sender()?;
    let args = save_args(&hogwarts, &id, &subject, &body, &login()?)?;
    row_of(&home, &hogwarts, args).await
}

/// `sales_email_hold` — keeps one email from leaving.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_email_hold(id: String) -> Result<EmailQueueRow, SalesError> {
    moved("hold", &id).await
}

/// `sales_email_release` — puts a held email back in the queue.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_email_release(id: String) -> Result<EmailQueueRow, SalesError> {
    moved("release", &id).await
}

/// `sales_email_top` — moves one email to the front.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_email_top(id: String) -> Result<EmailQueueRow, SalesError> {
    moved("top", &id).await
}
