//! Model adapters. A `Wire` takes one [`Request`], streams the answer and returns the assembled
//! [`Response`]. `messages` speaks the Anthropic format, `chat` the `OpenAI` chat-completions format.

pub mod chat;
pub mod chat_stream;
pub mod messages;
pub mod messages_stream;
pub mod sse;

use std::{future::Future, pin::Pin, time::Duration};

use tokio::sync::mpsc;

use super::model::{Request, Response};

/// A boxed future: what keeps `Wire`, `Tool` and `Gate` usable as `dyn`.
pub type BoxFut<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// What a wire reports while the answer is still arriving.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WireEvent {
    Text(String),
    Thinking(String),
    /// A tool call began; its arguments are still streaming.
    ToolStart { id: String, name: String },
    /// A call was refused as overloaded and will be tried again after `wait`.
    Retry { attempt: u32, wait: Duration, reason: String },
}

#[derive(Debug, thiserror::Error)]
pub enum WireError {
    #[error("could not reach the model: {0}")]
    Network(String),
    #[error("the model answered {status}: {body}")]
    Status { status: u16, body: String },
    #[error("the model reported an error: {0}")]
    Model(String),
    #[error("the stream ended early or was malformed: {0}")]
    Stream(String),
}

impl WireError {
    /// Worth another attempt after a pause.
    #[must_use]
    pub fn overloaded(&self) -> bool {
        match self {
            Self::Status { status, .. } => matches!(*status, 429 | 503 | 529),
            Self::Model(m) => m.contains("overloaded") || m.contains("rate_limit"),
            _ => false,
        }
    }
}

pub trait Wire: Send + Sync {
    /// Streams one call. Events go to `tx` as they arrive; the whole answer is the return value.
    fn stream<'a>(&'a self, req: &'a Request, tx: mpsc::Sender<WireEvent>) -> BoxFut<'a, Result<Response, WireError>>;
}

/// How a request proves who sends it.
#[derive(Debug, Clone)]
pub enum Auth {
    None,
    Bearer(String),
    ApiKey(String),
}

/// The pause before retry number `attempt` (1-based): `base * 2^(attempt-1)`, plus up to a quarter more at random.
#[must_use]
pub fn backoff(base: Duration, attempt: u32) -> Duration {
    let exp = base.saturating_mul(1 << attempt.saturating_sub(1).min(6));
    let mut b = [0u8; 2];
    let _ = getrandom::fill(&mut b);
    let jitter = u128::from(u16::from_le_bytes(b)) % 256;
    exp + Duration::from_millis(u64::try_from(exp.as_millis() * jitter / 1024).unwrap_or(0))
}

/// Runs `attempt`, retrying overload answers up to `max_retries` times with jittered backoff.
pub(crate) async fn with_retry<F, Fut>(base: Duration, max_retries: u32, tx: &mpsc::Sender<WireEvent>, mut attempt: F) -> Result<Response, WireError>
where
    F: FnMut() -> Fut,
    Fut: Future<Output = Result<Response, WireError>>,
{
    let mut n = 0;
    loop {
        match attempt().await {
            Err(e) if e.overloaded() && n < max_retries => {
                n += 1;
                let wait = backoff(base, n);
                let _ = tx.send(WireEvent::Retry { attempt: n, wait, reason: e.to_string() }).await;
                tokio::time::sleep(wait).await;
            }
            other => return other,
        }
    }
}
