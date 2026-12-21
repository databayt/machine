//! sales — `sales_out`: what goes out today. One route on every computer: sales-sync pushes it every few minutes.

use super::{actions::kun, out::{self, OutToday}, types::SalesError};

/// `sales_out` — today's sends and what each lane would send next; `None` while kun holds none (an older Mac, or the script failed).
#[tauri::command]
pub(super) async fn sales_out() -> Result<Option<OutToday>, SalesError> {
    out::out(&kun()?).await
}
