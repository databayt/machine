//! The two commands of the runner's row on Sales > Going out.

use super::{
    runner::{self, Computer, SalesRunner},
    runner_run::{Here, state_dir},
    types::SalesError,
};

fn view() -> Result<SalesRunner, SalesError> {
    let dir = state_dir().ok_or_else(|| SalesError::Run("could not find the home folder".to_owned()))?;
    let here = Here { dir: dir.clone() };
    // Off Windows nothing is asked: the row never shows there.
    let allowed = here.windows() && here.runner_login().is_some();
    Ok(SalesRunner { allowed, on: here.switched_on(), last: runner::load(&dir) })
}

/// `sales_runner` — whether this computer may send school emails by itself, whether it is switched on, and its last run.
#[tauri::command(async)]
pub(super) fn sales_runner() -> Result<SalesRunner, SalesError> {
    view()
}

/// `sales_runner_set` — the person stops or restarts their own computer's sending; the choice is kept.
#[tauri::command(async)]
pub(super) fn sales_runner_set(on: bool) -> Result<SalesRunner, SalesError> {
    let dir = state_dir().ok_or_else(|| SalesError::Run("could not find the home folder".to_owned()))?;
    runner::set_switch(&dir, on).map_err(|e| SalesError::Run(format!("could not keep the choice: {e}")))?;
    view()
}
