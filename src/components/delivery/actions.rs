use serde::Serialize;
use tauri::{Runtime, ipc::Invoke};

use super::{types::{DeliveryReport, DeliveryView}, view::view_of};
use crate::network::api::{Api, ApiError, HttpApi, get_json};

/// Where kun serves the report.
pub(super) const PATH: &str = "/api/machine/delivery";

#[derive(Debug, thiserror::Error)]
pub(super) enum DeliveryError {
    /// A 404: kun has no such endpoint yet.
    #[error("Delivery numbers are not available yet")]
    NotYet,
    #[error("{0}")]
    Api(String),
}

impl Serialize for DeliveryError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// One line for any failure: a refusal names only its status, never kun's body.
fn line(e: ApiError) -> DeliveryError {
    match e {
        ApiError::Status { status: 404, .. } => DeliveryError::NotYet,
        ApiError::Status { status, .. } => DeliveryError::Api(format!("kun answered {status}")),
        other => DeliveryError::Api(other.to_string().lines().next().unwrap_or_default().to_owned()),
    }
}

/// The report from `api`, ordered for the page. `now` is epoch seconds.
///
/// # Errors
/// [`DeliveryError::NotYet`] on a 404, else one line saying what failed.
pub(super) async fn report_with(api: &impl Api, now: u64) -> Result<DeliveryView, DeliveryError> {
    let report: DeliveryReport = get_json(api, PATH).await.map_err(line)?;
    Ok(view_of(report, now))
}

/// `report` — every repo's `main` and delivery numbers, read from kun with the machine's token.
#[tauri::command]
async fn report() -> Result<DeliveryView, DeliveryError> {
    let api = HttpApi::from_process().map_err(line)?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    report_with(&api, now).await
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![report]
}
