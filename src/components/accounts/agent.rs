use super::{
    config::{AGENT_TIMEOUT_SECS, GUARDRAILS},
    types::{AccountsError, BrandRef},
    validation::{valid_id, valid_target},
};

/// The prompt of a setup run. `id` and `target` have been checked (the id exists, the target is person, org or one
/// of the entity's brands), so nothing else can ride in. Pure.
#[must_use]
pub fn setup_prompt(id: &str, target: &str) -> String {
    format!("Use the account skill to set up {id} for {target}. Stop at every [YOU] or [OWNER] gate and say what waits. {GUARDRAILS}")
}

/// Checks the page's two words and builds the prompt.
///
/// # Errors
/// [`AccountsError::BadId`], [`AccountsError::NotFound`] or [`AccountsError::BadTarget`].
pub fn checked_prompt(id: &str, target: &str, known: &[String], brands: &[BrandRef]) -> Result<String, AccountsError> {
    if !valid_id(id) {
        return Err(AccountsError::BadId);
    }
    if !known.iter().any(|k| k == id) {
        return Err(AccountsError::NotFound);
    }
    if !valid_target(target, brands) {
        return Err(AccountsError::BadTarget);
    }
    Ok(setup_prompt(id, target))
}

/// Runs the ladder's first working agent over the prompt, in the kun folder, under the readiness run lock.
/// Returns the brain that answered.
///
/// # Errors
/// The lock is held, no agent is signed in, or the run failed.
pub(super) async fn run(prompt: &str, channel: tauri::ipc::Channel<crate::driver::Event>) -> Result<String, AccountsError> {
    crate::setup::run_agent(prompt, AGENT_TIMEOUT_SECS, channel).await.map_err(|e| AccountsError::Run(e.to_string()))
}
