use super::model::RepoError;
use crate::network::api::{self, Api};

/// The path of kun's org list: the repos this login may see and the outside repos we reference.
const ORG_PATH: &str = "/api/machine/repos";

/// kun's `GET /api/machine/repos`, passed through as it came. An older kun has no `references` or
/// `products`; the answer always carries both (empty), so the page never branches on them.
pub(super) async fn org_with(api: &impl Api) -> Result<serde_json::Value, RepoError> {
    let mut answer: serde_json::Value = api::get_json(api, ORG_PATH)
        .await
        .map_err(|e| RepoError::Api(e.to_string()))?;
    if let Some(map) = answer.as_object_mut() {
        map.entry("repos").or_insert_with(|| serde_json::json!([]));
        map.entry("references").or_insert_with(|| serde_json::json!([]));
        map.entry("products").or_insert_with(|| serde_json::json!([]));
    }
    Ok(answer)
}
