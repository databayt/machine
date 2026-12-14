//! sales — the outreach line and its chats through kun's routes (`line`, `chats`, `chats/<id>`). Every call is the network
//! feature's bearer client; the line's secret never leaves kun, and no message text is logged or stored here.

use serde_json::json;

use super::{
    SalesError,
    line::{self, ChatAction, ChatMessage, ChatRow, LineAction, LineState},
    pair::{self, LinePair},
    remote::run,
};
use crate::network::api::Api;

/// The line now.
///
/// # Errors
/// When kun cannot be reached, refuses, or the line is not set up.
pub(super) async fn line_state(api: &impl Api) -> Result<LineState, SalesError> {
    api.get("/api/machine/sales/line").await.map(|t| line::parse_line(&t)).map_err(|e| run(&e))
}

/// Applies one control and answers the line as it is after.
///
/// # Errors
/// When kun cannot be reached, refuses, or the line is not set up.
pub(super) async fn line_act(api: &impl Api, action: &LineAction) -> Result<LineState, SalesError> {
    api.post("/api/machine/sales/line", action.body().to_string()).await.map(|t| line::parse_line(&t)).map_err(|e| run(&e))
}

/// Whether a number is linked.
///
/// # Errors
/// When kun cannot be reached, refuses, or the line is not set up.
pub(super) async fn pair_state(api: &impl Api) -> Result<LinePair, SalesError> {
    api.get("/api/machine/sales/line/pair").await.map(|t| pair::parse_pair(&t)).map_err(|e| run(&e))
}

/// Starts linking a number.
///
/// # Errors
/// When the number is not international digits, or kun cannot be reached or refuses (linking needs engine rights).
pub(super) async fn pair(api: &impl Api, number: Option<&str>) -> Result<LinePair, SalesError> {
    let body = pair::pair_body(number)?;
    api.post("/api/machine/sales/line/pair", body.to_string()).await.map(|t| pair::parse_pair(&t)).map_err(|e| run(&e))
}

/// The live chats.
///
/// # Errors
/// When kun cannot be reached, refuses, or the line is not set up.
pub(super) async fn chats(api: &impl Api) -> Result<Vec<ChatRow>, SalesError> {
    api.get("/api/machine/sales/chats").await.map(|t| line::parse_chats(&t)).map_err(|e| run(&e))
}

/// One chat's messages, oldest first.
///
/// # Errors
/// When the id is not a school, or kun cannot be reached or refuses.
pub(super) async fn chat_messages(api: &impl Api, company_id: &str) -> Result<Vec<ChatMessage>, SalesError> {
    line::check_company(company_id)?;
    api.get(&format!("/api/machine/sales/chats/{company_id}")).await.map(|t| line::parse_messages(&t)).map_err(|e| run(&e))
}

/// Takes a chat over from the agent, or gives it back.
///
/// # Errors
/// When the id is not a school, or kun cannot be reached or refuses.
pub(super) async fn chat_act(api: &impl Api, company_id: &str, action: ChatAction) -> Result<(), SalesError> {
    line::check_company(company_id)?;
    api.post("/api/machine/sales/chats", json!({ "companyId": company_id, "action": action.word() }).to_string()).await.map(|_| ()).map_err(|e| run(&e))
}
