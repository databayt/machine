//! The service's shared state of the loop: `GET /v1/loop` (the config every machine judges by, the pause, the work of every
//! machine), `POST /v1/loop/pause`, and the claims that let exactly one machine act on a report.

use serde_json::json;

use super::{
    service::{Service, ServiceError},
    wire::{CLAIM_TTL, LoopRaw, parse_loop, valid_by, valid_claim_key},
};

impl Service {
    /// The loop as the service holds it.
    ///
    /// # Errors
    /// The service's refusal (`Forbidden` when this computer's department may not read reports) or a transport failure.
    pub async fn loop_state(&self) -> Result<LoopRaw, ServiceError> {
        let text = self.send(self.get("loop")).await?.text().await.map_err(|e| ServiceError::Transport(e.without_url().to_string()))?;
        parse_loop(&text).map_err(ServiceError::Bad)
    }

    /// Pauses or resumes every machine. `by` `auto` may only pause.
    ///
    /// # Errors
    /// A bad name, the service's refusal or a transport failure.
    pub async fn pause(&self, on: bool, by: &str, why: &str) -> Result<(), ServiceError> {
        if !valid_by(by) || (!on && by == "auto") {
            return Err(ServiceError::Bad("that pause is not allowed".into()));
        }
        let body = if why.is_empty() { json!({ "on": on, "by": by }) } else { json!({ "on": on, "by": by, "why": why }) };
        self.send(self.post("loop/pause").json(&body)).await.map(|_| ())
    }

    /// Claims `key` for `by` for ten minutes (the same `by` renews). `Ok(false)` when another machine holds it.
    ///
    /// # Errors
    /// A bad key or name, the service's refusal or a transport failure.
    pub async fn claim(&self, key: &str, by: &str) -> Result<bool, ServiceError> {
        if !valid_claim_key(key) || !valid_by(by) {
            return Err(ServiceError::Bad("that claim is not allowed".into()));
        }
        match self.send(self.post("claims").json(&json!({ "key": key, "by": by, "ttl": CLAIM_TTL }))).await {
            Ok(_) => Ok(true),
            Err(ServiceError::Conflict) => Ok(false),
            Err(e) => Err(e),
        }
    }

    /// Lets go of a claim (nothing was decided, so another machine may try).
    ///
    /// # Errors
    /// As [`Service::claim`].
    pub async fn release(&self, key: &str, by: &str) -> Result<(), ServiceError> {
        if !valid_claim_key(key) || !valid_by(by) {
            return Err(ServiceError::Bad("that claim is not allowed".into()));
        }
        self.send(self.post("claims/release").json(&json!({ "key": key, "by": by }))).await.map(|_| ())
    }
}
