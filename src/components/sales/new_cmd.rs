//! sales — `sales_new`: the records that arrived in the last few days.

use super::{actions::kun, new_today::{self, NewToday}, types::SalesError};

/// `sales_new` — records created in the last `days` days (1 to 14), per brand, from kun.
#[tauri::command]
pub(super) async fn sales_new(days: u32) -> Result<NewToday, SalesError> {
    new_today::new_today(&kun()?, days).await
}
