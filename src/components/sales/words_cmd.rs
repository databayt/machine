//! sales — the commands of the Messages tab: the funnel's words, the openers, and the suggestions people make for them.

use super::{
    actions::{kun, remote},
    config::SCRIPT_TIMEOUT,
    scripts::{checkout, edit_args, or_failure, parse_edit, run_pnpm},
    parse::read_small,
    queries::hogwarts_dir,
    suggest::{self, variant_listed, SuggestTarget, Suggestion},
    types::SalesError,
    words::{self, FunnelBrand, Opener},
};

/// `sales_funnel_text` — every brand's funnel stages with the text of each part.
#[tauri::command]
pub(super) async fn sales_funnel_text() -> Result<Vec<FunnelBrand>, SalesError> {
    words::funnel(&kun()?).await
}

/// `sales_openers` — the openers of one brand (or all), the ones in use first.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_openers(brand: Option<String>) -> Result<Vec<Opener>, SalesError> {
    words::openers(&kun()?, brand.as_deref()).await
}

/// `sales_suggestions` — every suggestion, newest first.
#[tauri::command]
pub(super) async fn sales_suggestions() -> Result<Vec<Suggestion>, SalesError> {
    suggest::suggestions(&kun()?).await
}

/// `sales_suggest` — proposes new words for an opener or a funnel part. Nothing that is sent changes.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_suggest(target: SuggestTarget, before: String, body: String, note: Option<String>) -> Result<Suggestion, SalesError> {
    suggest::suggest(&kun()?, &target, &before, &body, note.as_deref()).await
}

/// The local edit of an opener: the same one `sales_edit_message` runs, on the Mac that sends it.
async fn edit_opener(variant_id: String, body: String) -> Result<(), SalesError> {
    let (home, hogwarts) = checkout("variant")?;
    let args = edit_args(&hogwarts, &variant_id, &body)?;
    let ran = run_pnpm(&home, &hogwarts, args, SCRIPT_TIMEOUT).await?;
    or_failure(parse_edit(&ran.stdout), &ran).map(|_| ())
}

/// Whether `id` is one of the hogwarts variants on this Mac (`variants.json`); an opener of kun's own files is not.
fn is_variant(id: &str) -> bool {
    let Some(home) = dirs::home_dir() else { return false };
    let file = hogwarts_dir(&home).join("scripts/funnel/templates/variants.json");
    read_small(&file).is_some_and(|t| variant_listed(&t, id))
}

/// `sales_suggest_decide` — the owner's Mac accepts or declines. Accepting an opener edits it in the hogwarts files first and only then
/// tells kun; on any other computer that is a plain error.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_suggest_decide(id: String, accept: bool, reason: Option<String>) -> Result<Suggestion, SalesError> {
    suggest::decide(&kun()?, remote(), &id, accept, reason.as_deref(), is_variant, edit_opener).await
}

/// `sales_suggest_remove` — takes a suggestion back (its author while it waits, or the owner's Mac).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_suggest_remove(id: String) -> Result<(), SalesError> {
    suggest::remove(&kun()?, &id).await
}
