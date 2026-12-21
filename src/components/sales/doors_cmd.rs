//! sales — the commands of the door screen. Both go through kun (`/api/machine/sales/doors`); the sales key is never here.

use super::{
    actions::kun,
    doors::{self, DoorsState},
    types::SalesError,
};
use crate::profile;

/// `sales_doors` — the door report for the last `weeks` weeks (default 8). A route or ledger that is not there yet answers `ready: false`.
#[tauri::command]
pub(super) async fn sales_doors(weeks: Option<u32>) -> Result<DoorsState, SalesError> {
    doors::doors(&kun()?, weeks).await
}

/// `sales_door_answer` — marks one lead answered, as this profile's login (or `team` when it has none). The page reads the report again after.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_door_answer(id: String, stage: Option<String>) -> Result<(), SalesError> {
    let login = profile::current().ok().map(|p| p.profile.login);
    doors::answer(&kun()?, &id, &doors::answered_by(login.as_deref()), stage.as_deref()).await
}
