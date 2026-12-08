use std::path::Path;

use super::{
    calls::{last_line, runner_call, script_call, strings},
    config::STATUS_TIMEOUT,
    parse::{parse_runner, parse_status},
    types::{Runner, RunnerStatus, ServerError, ServerStatus},
};

/// Reads the state. Any failure is `supported: false` with one readable line, never an error.
pub async fn status_with<R: Runner>(runner: &R, os: &str, kun: &Path) -> ServerStatus {
    let call = match script_call(os, kun, &strings(&["status", "--json"]), STATUS_TIMEOUT) {
        Ok(c) => c,
        // No script for this OS is "not supported", not a failure worth a red line.
        Err(ServerError::NoScript) => return ServerStatus::unsupported(os, None),
        Err(e) => return ServerStatus::unsupported(os, Some(e.to_string())),
    };
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => parse_status(os, &out.stdout),
        Ok(out) => ServerStatus::unsupported(os, Some(last_line(&out))),
        Err(e) => ServerStatus::unsupported(os, Some(e)),
    }
}

/// The runner's state. An older kun, a failure or garbage all read as unavailable and off.
pub async fn runner_status_with<R: Runner>(runner: &R, kun: &Path) -> RunnerStatus {
    let call = match runner_call(kun, &["status", "--json"], STATUS_TIMEOUT) {
        Ok(c) => c,
        Err(ServerError::NoRunnerVerbs) => return RunnerStatus::unavailable(None),
        Err(e) => return RunnerStatus::unavailable(Some(e.to_string())),
    };
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => parse_runner(&out.stdout),
        Ok(out) => RunnerStatus::unavailable(Some(last_line(&out))),
        Err(e) => RunnerStatus::unavailable(Some(e)),
    }
}
