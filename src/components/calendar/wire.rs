//! The HTTP wire: one trait the service is generic over, and the real one on `reqwest`.
//!
//! The DAV requests are built by `mailcraft-dav` (it holds each one to the account's origin and to
//! its collection); this only carries them. No redirect is followed, so a server cannot send the
//! password somewhere else.

use std::{sync::OnceLock, time::Duration};

use mailcraft_dav::http::HttpRequest;

use super::model::{CalError, MAX_ANSWER, TIMEOUT_SECS};

/// A request, whoever built it.
#[derive(Debug, Clone)]
pub struct Req {
    pub method: String,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Req {
    /// The one `mailcraft-dav` built.
    #[must_use]
    pub fn of(r: &HttpRequest) -> Self {
        Self {
            method: r.method().as_str().to_owned(),
            url: r.url().to_owned(),
            headers: r.fields().map(|(n, v)| (n.to_owned(), v.to_owned())).collect(),
            body: r.body().to_vec(),
        }
    }
}

/// What came back: the status, the `ETag` header, the body.
#[derive(Debug, Clone, Default)]
pub struct Resp {
    pub status: u16,
    pub etag: Option<String>,
    pub body: Vec<u8>,
}

/// The wire. Each call is bounded by a timeout.
#[allow(async_fn_in_trait)]
pub trait Wire {
    async fn send(&self, req: &Req) -> Result<Resp, CalError>;
}

/// `reqwest` over rustls.
pub struct RealWire;

impl Wire for RealWire {
    async fn send(&self, req: &Req) -> Result<Resp, CalError> {
        // One client for the app: its connections to the server are kept and reused.
        static CLIENT: OnceLock<Result<reqwest::Client, ()>> = OnceLock::new();
        let client = CLIENT
            .get_or_init(|| {
                reqwest::Client::builder()
                    .timeout(Duration::from_secs(TIMEOUT_SECS))
                    .redirect(reqwest::redirect::Policy::none())
                    .build()
                    .map_err(|_| ())
            })
            .as_ref()
            .map_err(|()| CalError::Failed)?;
        let method = reqwest::Method::from_bytes(req.method.as_bytes()).map_err(|_| CalError::Failed)?;
        let mut builder = client.request(method, &req.url).body(req.body.clone());
        for (name, value) in &req.headers {
            builder = builder.header(name, value);
        }
        let mut resp = builder.send().await.map_err(|_| CalError::Unreachable)?;
        let status = resp.status().as_u16();
        let etag = resp.headers().get("etag").and_then(|v| v.to_str().ok()).map(str::to_owned);
        let mut body: Vec<u8> = Vec::new();
        while let Some(chunk) = resp.chunk().await.map_err(|_| CalError::Unreachable)? {
            if body.len() + chunk.len() > MAX_ANSWER {
                return Err(CalError::Failed);
            }
            body.extend_from_slice(&chunk);
        }
        Ok(Resp { status, etag, body })
    }
}
