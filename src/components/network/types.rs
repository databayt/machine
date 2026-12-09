use serde::Serialize;

use super::{api::ApiError, model::HealthReport, register};

#[derive(Debug, thiserror::Error)]
pub enum NetError {
    #[error(transparent)]
    Api(#[from] ApiError),
    #[error("{0}")]
    Invalid(&'static str),
    #[error("credential store: {0}")]
    Store(String),
    #[error(transparent)]
    Register(#[from] register::RegisterError),
    #[error("only a lead can decide a request")]
    Forbidden,
    #[error("the check did not finish")]
    Join,
}

impl Serialize for NetError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// What one pass produced: the report, and what the heartbeat answered.
#[derive(Debug)]
pub struct Cycle {
    pub report: HealthReport,
    pub unread: Result<u32, ApiError>,
    /// How long the heartbeat took to answer, in ms: the line's latency.
    pub latency_ms: f64,
}
