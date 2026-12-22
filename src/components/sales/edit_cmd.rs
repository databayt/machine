//! sales — `sales_edit_message`: a person's new words for a queued message, written by the hogwarts script
//! (`variant.ts edit`, which keeps a sent or approved version and points the waiting waves at the new text).

use super::{
    actions::remote,
    config::SCRIPT_TIMEOUT,
    scripts::{checkout, edit_args, or_failure, parse_edit, run_pnpm},
    types::{Edited, SalesError},
};

/// `sales_edit_message` — `body` keeps its `{school}`, `{video}`, `{deck}`, `{price}` and `{line}` blanks.
///
/// # Errors
/// On a computer without the hogwarts checkout, for a text or id the script refuses, or when it cannot run.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_edit_message(variant_id: String, body: String) -> Result<Edited, SalesError> {
    if remote() {
        return Err(SalesError::Run("messages are edited on the Mac that sends them".to_owned()));
    }
    let (home, hogwarts) = checkout("variant")?;
    let args = edit_args(&hogwarts, &variant_id, &body)?;
    let ran = run_pnpm(&home, &hogwarts, args, SCRIPT_TIMEOUT).await?;
    or_failure(parse_edit(&ran.stdout), &ran)
}
