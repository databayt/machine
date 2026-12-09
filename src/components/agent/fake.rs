//! A scripted `Wire` for tests: replays prepared answers and records every request it was given.
#![allow(clippy::missing_errors_doc, clippy::must_use_candidate)]

use std::{collections::VecDeque, sync::Mutex, time::Duration};

use serde_json::Value;
use tokio::sync::mpsc;

use super::{
    model::{Block, Message, Request, Response, StopReason, Usage},
    wire::{BoxFut, Wire, WireError, WireEvent},
};

pub struct Fake {
    script: Mutex<VecDeque<Result<Response, WireError>>>,
    pub requests: Mutex<Vec<Request>>,
    /// Each call waits this long first (to cancel during it).
    pub delay: Duration,
}

impl Fake {
    pub fn new(script: Vec<Result<Response, WireError>>) -> Self {
        Self { script: Mutex::new(script.into()), requests: Mutex::new(Vec::new()), delay: Duration::ZERO }
    }

    pub fn calls(&self) -> usize {
        self.requests.lock().map_or(0, |r| r.len())
    }
}

pub fn text_turn(text: &str, context: u64) -> Result<Response, WireError> {
    Ok(Response {
        message: Message::assistant(vec![Block::Text { text: text.into() }]),
        stop: StopReason::EndTurn,
        usage: Usage { input_tokens: context, output_tokens: 5, ..Usage::default() },
    })
}

pub fn tool_turn(calls: &[(&str, &str, Value)], context: u64) -> Result<Response, WireError> {
    Ok(Response {
        message: Message::assistant(calls.iter().map(|(id, name, input)| Block::ToolUse { id: (*id).into(), name: (*name).into(), input: input.clone() }).collect()),
        stop: StopReason::ToolUse,
        usage: Usage { input_tokens: context, output_tokens: 5, ..Usage::default() },
    })
}

impl Wire for Fake {
    fn stream<'a>(&'a self, req: &'a Request, tx: mpsc::Sender<WireEvent>) -> BoxFut<'a, Result<Response, WireError>> {
        Box::pin(async move {
            if let Ok(mut r) = self.requests.lock() {
                r.push(req.clone());
            }
            if !self.delay.is_zero() {
                tokio::time::sleep(self.delay).await;
            }
            let next = self.script.lock().ok().and_then(|mut s| s.pop_front());
            let resp = next.unwrap_or_else(|| Err(WireError::Stream("the script ran out".into())))?;
            let text = resp.message.text();
            if !text.is_empty() {
                let _ = tx.send(WireEvent::Text(text)).await;
            }
            Ok(resp)
        })
    }
}
