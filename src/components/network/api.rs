//! The HTTP edge: one trait, so the loop and the gate are tested against a mock and only
//! `HttpApi` ever touches the network. Every call carries `Authorization: Bearer <machine token>`.

use std::{future::Future, time::Duration};

use serde::de::DeserializeOwned;

/// Where kun's API lives: `KUN_API`, else production — in a dev build too. Port 3000 is the app's own page
/// server under `pnpm tauri dev`, so a localhost default reached no kun at all (databayt/machine#187); to test
/// against a local kun, start the app with `KUN_API=http://localhost:<port>`.
#[must_use]
pub fn api_base(env: Option<&str>) -> String {
    match env.map(str::trim).filter(|s| !s.is_empty()) {
        Some(url) => url.trim_end_matches('/').to_owned(),
        None => "https://kun.databayt.org".to_owned(),
    }
}

#[derive(Debug, thiserror::Error)]
pub enum ApiError {
    #[error("no machine token: ask Abdout for one and paste it in settings")]
    NoToken,
    #[error("kun answered {status}: {body}")]
    Status { status: u16, body: String },
    #[error("could not reach kun: {0}")]
    Transport(String),
    /// The request ran out of time (set by `post_stream` only).
    #[error("kun did not answer in time: {0}")]
    Timeout(String),
    #[error("kun's answer was not understood: {0}")]
    Decode(String),
}

/// A bare JSON transport. Paths start with `/api/machine/`.
pub trait Api: Send + Sync {
    /// # Errors
    /// On a missing token, a non-2xx answer or a network failure.
    fn get(&self, path: &str) -> impl Future<Output = Result<String, ApiError>> + Send;
    /// # Errors
    /// As [`Api::get`].
    fn post(
        &self,
        path: &str,
        body: String,
    ) -> impl Future<Output = Result<String, ApiError>> + Send;
    /// PUT a JSON body. A provided method, so a transport that never writes this way (a test double) needs nothing; only
    /// [`HttpApi`] sends.
    ///
    /// # Errors
    /// As [`Api::get`]; a transport without PUT answers [`ApiError::Transport`].
    fn put(
        &self,
        _path: &str,
        _body: String,
    ) -> impl Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(Err(ApiError::Transport(
            "this transport cannot PUT".to_owned(),
        )))
    }
    /// PATCH a JSON body (a provided method, like `put`).
    ///
    /// # Errors
    /// As [`Api::put`].
    fn patch(
        &self,
        _path: &str,
        _body: String,
    ) -> impl Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(Err(ApiError::Transport("this transport cannot PATCH".to_owned())))
    }
    /// DELETE with a JSON body (a provided method, like `put`).
    ///
    /// # Errors
    /// As [`Api::put`].
    fn delete(
        &self,
        _path: &str,
        _body: String,
    ) -> impl Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(Err(ApiError::Transport("this transport cannot DELETE".to_owned())))
    }
    /// POST one file as `multipart/form-data` (the report block's voice note). A provided method, so a
    /// transport that never uploads (a test double) needs nothing; only [`HttpApi`] sends.
    ///
    /// # Errors
    /// As [`Api::get`]; a transport without multipart answers [`ApiError::Transport`].
    fn post_multipart(
        &self,
        _path: &str,
        _field: &str,
        _filename: &str,
        _mime: &str,
        _bytes: Vec<u8>,
    ) -> impl Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(Err(ApiError::Transport(
            "this transport cannot send multipart".to_owned(),
        )))
    }
}

/// GET and decode.
///
/// # Errors
/// From the transport, or when the answer does not match `T`.
pub async fn get_json<T: DeserializeOwned>(api: &impl Api, path: &str) -> Result<T, ApiError> {
    let text = api.get(path).await?;
    serde_json::from_str(&text).map_err(|e| ApiError::Decode(e.to_string()))
}

/// POST a serializable body and decode the answer.
///
/// # Errors
/// From the transport, or when the answer does not match `T`.
pub async fn post_json<T: DeserializeOwned>(
    api: &impl Api,
    path: &str,
    body: &impl serde::Serialize,
) -> Result<T, ApiError> {
    let body = serde_json::to_string(body).map_err(|e| ApiError::Decode(e.to_string()))?;
    let text = api.post(path, body).await?;
    serde_json::from_str(&text).map_err(|e| ApiError::Decode(e.to_string()))
}

/// POST a run receipt. kun answers 409 `{ ok: false, error }` unless the caller holds the task.
///
/// # Errors
/// [`ApiError::Decode`] when the receipt breaks the schema (nothing is sent), else from the
/// transport; a refusal is a 409 [`ApiError::Status`].
pub async fn post_receipt(
    api: &impl Api,
    receipt: &super::model::Receipt,
) -> Result<serde_json::Value, ApiError> {
    receipt
        .validate()
        .map_err(|e| ApiError::Decode(e.to_owned()))?;
    post_json(api, "/api/machine/receipt", receipt).await
}

/// The real transport: reqwest + rustls, the token read from the OS store on every call.
pub struct HttpApi {
    base: String,
    client: reqwest::Client,
}

impl HttpApi {
    /// # Errors
    /// When the HTTP client cannot be built.
    pub fn from_process() -> Result<Self, ApiError> {
        let base = api_base(std::env::var("KUN_API").ok().as_deref());
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .user_agent(concat!("kun-machine/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|e| ApiError::Transport(e.to_string()))?;
        Ok(Self { base, client })
    }

    /// The API base URL this transport talks to (a dev build and production differ).
    #[must_use]
    pub fn base(&self) -> &str {
        &self.base
    }

    async fn send(&self, builder: reqwest::RequestBuilder) -> Result<String, ApiError> {
        // The credential store can take ~100 ms on a cold read: keep it off the async workers.
        let token = tokio::task::spawn_blocking(super::token::load)
            .await
            .map_err(|e| ApiError::Transport(e.to_string()))?
            .map_err(ApiError::Transport)?
            .ok_or(ApiError::NoToken)?;
        Self::finish(builder.bearer_auth(token)).await
    }

    /// POSTs a JSON body and hands back the response before its body is read, for a server-sent-events answer. A
    /// non-2xx answer is a status error. The caller reads the stream (`Response::chunk`).
    ///
    /// # Errors
    /// On a missing token, a network failure or a non-2xx answer.
    pub async fn post_stream(&self, path: &str, body: String, limit: Duration) -> Result<reqwest::Response, ApiError> {
        let token = tokio::task::spawn_blocking(super::token::load)
            .await
            .map_err(|e| ApiError::Transport(e.to_string()))?
            .map_err(ApiError::Transport)?
            .ok_or(ApiError::NoToken)?;
        let res = self
            .client
            .post(format!("{}{path}", self.base))
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .header(reqwest::header::ACCEPT, "text/event-stream")
            .bearer_auth(token)
            .timeout(limit)
            .body(body)
            .send()
            .await
            .map_err(|e| {
                let timed_out = e.is_timeout();
                let msg = e.without_url().to_string();
                if timed_out { ApiError::Timeout(msg) } else { ApiError::Transport(msg) }
            })?;
        if res.status().is_success() {
            return Ok(res);
        }
        let status = res.status().as_u16();
        let body = res.text().await.unwrap_or_default();
        Err(ApiError::Status { status, body: body.chars().take(500).collect() })
    }

    /// Sends the request and reads the answer: the body on 2xx, a status error otherwise.
    async fn finish(builder: reqwest::RequestBuilder) -> Result<String, ApiError> {
        let res = builder
            .send()
            .await
            .map_err(|e| ApiError::Transport(e.without_url().to_string()))?;
        let status = res.status();
        let body = res
            .text()
            .await
            .map_err(|e| ApiError::Transport(e.without_url().to_string()))?;
        if status.is_success() {
            Ok(body)
        } else {
            Err(ApiError::Status {
                status: status.as_u16(),
                body: body.chars().take(8000).collect(),
            })
        }
    }
}

impl Api for HttpApi {
    async fn get(&self, path: &str) -> Result<String, ApiError> {
        self.send(self.client.get(format!("{}{path}", self.base)))
            .await
    }

    async fn post(&self, path: &str, body: String) -> Result<String, ApiError> {
        let req = self
            .client
            .post(format!("{}{path}", self.base))
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .body(body);
        self.send(req).await
    }

    async fn put(&self, path: &str, body: String) -> Result<String, ApiError> {
        let req = self
            .client
            .put(format!("{}{path}", self.base))
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .body(body);
        self.send(req).await
    }

    async fn patch(&self, path: &str, body: String) -> Result<String, ApiError> {
        let url = format!("{}{path}", self.base);
        self.send(self.client.patch(url).header(reqwest::header::CONTENT_TYPE, "application/json").body(body)).await
    }

    async fn delete(&self, path: &str, body: String) -> Result<String, ApiError> {
        let url = format!("{}{path}", self.base);
        self.send(self.client.delete(url).header(reqwest::header::CONTENT_TYPE, "application/json").body(body)).await
    }

    async fn post_multipart(
        &self,
        path: &str,
        field: &str,
        filename: &str,
        mime: &str,
        bytes: Vec<u8>,
    ) -> Result<String, ApiError> {
        let part = reqwest::multipart::Part::bytes(bytes)
            .file_name(filename.to_owned())
            .mime_str(mime)
            .map_err(|e| ApiError::Transport(e.to_string()))?;
        let form = reqwest::multipart::Form::new().part(field.to_owned(), part);
        self.send(self.client.post(format!("{}{path}", self.base)).multipart(form))
            .await
    }
}

/// Registering is the one call with no machine token yet: the body carries a GitHub token instead.
impl super::register::Registrar for HttpApi {
    async fn post_register(&self, body: String) -> Result<String, ApiError> {
        Self::finish(
            self.client
                .post(format!("{}/api/machine/register", self.base))
                .header(reqwest::header::CONTENT_TYPE, "application/json")
                .body(body),
        )
        .await
    }
}
