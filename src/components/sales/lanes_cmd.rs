//! sales — the command of the Queue tab's lane facts.

use std::time::{SystemTime, UNIX_EPOCH};

use super::{
    actions::{kun, sales_state},
    lanes::{LANES, LaneRow, lane_rows},
    remote_line,
    types::SalesError,
};

/// `sales_lanes` — every outreach lane with what it waits for, who sends it, its last progress and its next step. Last progress comes from the
/// sales state (lists drawn and approved) and the line's count of today's sends; a source that cannot be read leaves "no record", never "stalled".
#[tauri::command]
pub(super) async fn sales_lanes() -> Result<Vec<LaneRow>, SalesError> {
    let state = sales_state().await.unwrap_or_default();
    let sent_today = match kun() {
        Ok(api) => remote_line::line_state(&api).await.ok().map(|l| l.sent_today),
        Err(_) => None,
    };
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    Ok(lane_rows(LANES, &state.waves, sent_today, now))
}
