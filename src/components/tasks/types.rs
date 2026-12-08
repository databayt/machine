use serde::Serialize;

use crate::network::api::ApiError;

#[derive(Debug, thiserror::Error)]
pub enum TaskError {
    #[error(transparent)]
    Api(#[from] ApiError),
    #[error("{0}")]
    Invalid(&'static str),
    #[error("task not found")]
    NotFound,
    #[error("not ready: {}", .0.join(", "))]
    NotReady(Vec<String>),
    #[error("kun refused: {0}")]
    Refused(String),
    #[error("{0}")]
    Local(String),
}

impl Serialize for TaskError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
