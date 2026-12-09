use serde::Serialize;

use super::{
    catalog::{Asset, Dirs, MODEL_SIZE},
    store::{file_len, read_fit, runner_binary},
};

// ---- the state the page polls --------------------------------------------------------------------------------------

/// What the install is doing right now (memory only; the disk tells the rest).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RunView {
    pub active: bool,
    pub checking: bool,
    pub error: Option<String>,
}

/// One answer to "where is the download": for the Settings row.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Status {
    /// `none` (not installed) · `downloading` · `paused` · `preparing` (checking, unpacking, timing) · `ready` · `slow`
    /// (installed, but this computer cannot carry it: `reason` is `slow` or `memory`) · `failed` (`reason` says why) ·
    /// `unsupported` (no build for this computer).
    pub state: &'static str,
    pub percent: u32,
    pub done_mb: u32,
    pub total_mb: u32,
    pub reason: Option<String>,
    pub fit_ms: Option<u64>,
    /// The server is up right now (so the next message needs no start).
    pub serving: bool,
}

fn mb(b: u64) -> u32 {
    u32::try_from(b / 1_048_576).unwrap_or(u32::MAX)
}

pub(super) fn status(state: &'static str, done: u64, total: u64, reason: Option<String>, fit_ms: Option<u64>) -> Status {
    let percent = done.saturating_mul(100).checked_div(total).map_or(0, |p| u32::try_from(p.min(100)).unwrap_or(100));
    Status { state, percent, done_mb: mb(done), total_mb: mb(total), reason, fit_ms, serving: false }
}

/// The status from the disk and the running install. Pure over `dirs`.
#[must_use]
pub fn status_of(dirs: &Dirs, asset: Option<&Asset>, run: &RunView) -> Status {
    let Some(asset) = asset else { return status("unsupported", 0, 0, None, None) };
    let total = asset.size + MODEL_SIZE;
    let runner = runner_binary(dirs).is_some();
    let model = file_len(&dirs.model()) == Some(MODEL_SIZE);
    let runner_done = if runner { asset.size } else { file_len(&dirs.archive(asset)).map_or_else(|| file_len(&dirs.archive_part(asset)).unwrap_or(0).min(asset.size), |_| asset.size) };
    let model_done = if model { MODEL_SIZE } else { file_len(&dirs.model_part()).unwrap_or(0).min(MODEL_SIZE) };
    let done = runner_done + model_done;
    if run.active {
        return status(if run.checking || (runner && model) { "preparing" } else { "downloading" }, done, total, None, None);
    }
    if let Some(e) = &run.error {
        return status("failed", done, total, Some(e.clone()), None);
    }
    if runner && model {
        return match read_fit(dirs) {
            Some(f) if f.ok => status("ready", total, total, None, Some(f.ms)),
            Some(f) => status("slow", total, total, f.why, Some(f.ms)),
            // Everything is here and the timing was not taken (the app stopped first): Resume takes it.
            None => status("paused", total, total, None, None),
        };
    }
    // A model that was already on this computer is adopted, not ours: with nothing of ours beside it (no runner, no archive,
    // no partial model) nothing was started here, so it is "not installed" and the person presses Download.
    if runner_done > 0 || (!model && model_done > 0) { status("paused", done, total, None, None) } else { status("none", 0, total, None, None) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serving_is_on_the_wire_and_off_where_nothing_asked() {
        let s = status("none", 0, 10, None, None);
        assert!(!s.serving);
        assert_eq!(serde_json::to_value(&s).unwrap()["serving"], false);
        assert_eq!(serde_json::to_value(Status { serving: true, ..s }).unwrap()["serving"], true);
    }
}
