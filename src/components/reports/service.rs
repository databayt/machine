//! The client of the shared report service (`report.databayt.org`, override `REPORT_SERVICE_URL`). With a judge key (macOS keychain,
//! generic password `report-judge-key`) it talks to the service itself; without one it uses the machine token against kun's proxy
//! (`<KUN_API>/api/machine/reports/...`, same paths, bodies and statuses). A credential is only ever a header.

use std::{path::PathBuf, sync::Mutex, time::Duration};

use reqwest::{StatusCode, header::CONTENT_TYPE};
use serde_json::Value;

use super::wire::{Remote, evidence_type, parse_queue, valid_base, valid_ref};

const DEFAULT_BASE: &str = "https://report.databayt.org";
const TIMEOUT: Duration = Duration::from_secs(20);
/// The queue gives at most this many reports a page.
const PAGE: usize = 100;
const MAX_PAGES: usize = 20;
const MAX_FILE: u64 = 25 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum ServiceError {
    #[error("this computer has neither a judge key nor a machine token")]
    NoKey,
    #[error("the report service refused this computer's credential")]
    Denied,
    /// Through the proxy: this computer's department may not read reports. The feature is off here, quietly.
    #[error("this computer's department may not read reports")]
    Forbidden,
    #[error("the report service does not have that")]
    NotFound,
    /// A person decided first.
    #[error("a person already decided this report")]
    Conflict,
    #[error("the report service answered {0}")]
    Status(u16),
    #[error("the report service could not be reached: {0}")]
    Transport(String),
    #[error("{0}")]
    Bad(String),
}

/// What the requests carry: the judge key straight to the service, or this machine's token to kun's proxy of it.
enum Auth {
    Direct(String),
    Proxy(String),
}

/// The one client of the report service. Whether it talks to the service itself (a judge key in the keychain) or through kun's
/// proxy (the machine token) is settled once, here: nothing else cares. Neither credential is in any error text, log or argument.
pub struct Service {
    base: String,
    auth: Auth,
    http: reqwest::Client,
}

static KEY: Mutex<Option<String>> = Mutex::new(None);

/// A key that can sit in a header: printable ASCII, no spaces.
fn header_safe(k: &str) -> bool {
    (8..=300).contains(&k.len()) && k.chars().all(|c| c.is_ascii_graphic())
}

#[cfg(target_os = "macos")]
async fn read_key() -> Option<String> {
    use std::process::Stdio;
    const KEY_TIMEOUT: Duration = Duration::from_secs(10);
    let mut cmd = tokio::process::Command::new("/usr/bin/security");
    cmd.args(["find-generic-password", "-s", "report-judge-key", "-w"]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    let out = tokio::time::timeout(KEY_TIMEOUT, cmd.output()).await.ok()?.ok()?;
    let key = String::from_utf8_lossy(&out.stdout).trim().to_owned();
    (out.status.success() && header_safe(&key)).then_some(key)
}

/// Only macOS keeps the judge key (in the keychain); a machine without it goes through the proxy.
#[cfg(not(target_os = "macos"))]
#[allow(clippy::unused_async)] // same signature as the macOS reader; there is no keychain to ask here
async fn read_key() -> Option<String> {
    None
}

fn client() -> Option<reqwest::Client> {
    reqwest::Client::builder().timeout(TIMEOUT).redirect(reqwest::redirect::Policy::none()).user_agent(concat!("kun-machine/", env!("CARGO_PKG_VERSION"))).build().ok()
}

/// The machine token the network feature uses, read off the async threads (the store is blocking).
async fn machine_token() -> Option<String> {
    tokio::task::spawn_blocking(|| crate::network::token::load().ok().flatten()).await.ok().flatten().filter(|t| header_safe(t))
}

/// Where kun's proxy of the service lives: `<KUN_API>/api/machine/reports`.
#[must_use]
pub fn proxy_base() -> String {
    format!("{}/api/machine/reports", crate::network::api::api_base(std::env::var("KUN_API").ok().as_deref()))
}

impl Service {
    /// The client, or `None` when this computer has neither a judge key nor a machine token (the feature is off) or an address is
    /// not allowed. A judge key goes straight to the service; otherwise the machine token goes to kun's proxy.
    pub async fn connect() -> Option<Self> {
        if crate::space::own() {
            return None;
        }
        if let Some(svc) = Self::direct().await {
            return Some(svc);
        }
        let base = proxy_base();
        if !valid_base(&base) {
            return None;
        }
        Some(Self { base, auth: Auth::Proxy(machine_token().await?), http: client()? })
    }

    async fn direct() -> Option<Self> {
        let base = std::env::var("REPORT_SERVICE_URL").ok().map(|b| b.trim().trim_end_matches('/').to_owned()).filter(|b| !b.is_empty()).unwrap_or_else(|| DEFAULT_BASE.to_owned());
        if !valid_base(&base) {
            return None;
        }
        let cached = KEY.lock().ok().and_then(|g| g.clone());
        let key = if let Some(k) = cached {
            k
        } else {
            let k = read_key().await?;
            if let Ok(mut g) = KEY.lock() {
                *g = Some(k.clone());
            }
            k
        };
        Some(Self { base, auth: Auth::Direct(key), http: client()? })
    }

    /// A client for a given address and credential, for tests that stand a fake service up.
    #[must_use]
    pub fn with(base: &str, secret: &str, proxy: bool) -> Self {
        let auth = if proxy { Auth::Proxy(secret.to_owned()) } else { Auth::Direct(secret.to_owned()) };
        Self { base: base.trim_end_matches('/').to_owned(), auth, http: reqwest::Client::new() }
    }

    /// Whether this client goes through kun's proxy.
    #[must_use]
    pub const fn proxied(&self) -> bool {
        matches!(self.auth, Auth::Proxy(_))
    }

    /// The address a fix script talks to, and the token it sends, when this machine uses the proxy (it has no judge key).
    #[must_use]
    pub fn proxy_env(&self) -> Option<(String, String)> {
        match &self.auth {
            Auth::Proxy(t) => Some((self.base.clone(), t.clone())),
            Auth::Direct(_) => None,
        }
    }

    /// The URL of a service path (`queue?after=0`): `<base>/v1/<path>` direct, `<proxy>/<path>` through the proxy.
    pub(super) fn url(&self, path: &str) -> String {
        match self.auth {
            Auth::Direct(_) => format!("{}/v1/{path}", self.base),
            Auth::Proxy(_) => format!("{}/{path}", self.base),
        }
    }

    pub(super) fn get(&self, path: &str) -> reqwest::RequestBuilder {
        self.http.get(self.url(path))
    }

    pub(super) fn post(&self, path: &str) -> reqwest::RequestBuilder {
        self.http.post(self.url(path))
    }

    pub(super) async fn send(&self, req: reqwest::RequestBuilder) -> Result<reqwest::Response, ServiceError> {
        let secret = match &self.auth {
            Auth::Direct(k) | Auth::Proxy(k) => k,
        };
        let res = req.bearer_auth(secret).send().await.map_err(|e| ServiceError::Transport(e.without_url().to_string()))?;
        match res.status() {
            s if s.is_success() => Ok(res),
            StatusCode::FORBIDDEN if self.proxied() => Err(ServiceError::Forbidden),
            StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
                // A key that stopped working is read again next time.
                if let Ok(mut g) = KEY.lock() {
                    *g = None;
                }
                Err(ServiceError::Denied)
            }
            StatusCode::NOT_FOUND => Err(ServiceError::NotFound),
            StatusCode::CONFLICT => Err(ServiceError::Conflict),
            s => Err(ServiceError::Status(s.as_u16())),
        }
    }

    /// One page of the queue: the reports changed after `after` (unix seconds), oldest change first.
    ///
    /// # Errors
    /// The service's refusal or a transport failure.
    pub async fn queue(&self, after: u64, waiting: bool) -> Result<Vec<Remote>, ServiceError> {
        let url = format!("queue?after={after}{}", if waiting { "&waiting=1" } else { "" });
        let text = self.send(self.get(&url)).await?.text().await.map_err(|e| ServiceError::Transport(e.without_url().to_string()))?;
        parse_queue(&text).map_err(ServiceError::Bad)
    }

    /// Every report changed after `after`, page by page.
    ///
    /// # Errors
    /// As [`Service::queue`].
    pub async fn queue_all(&self, after: u64, waiting: bool) -> Result<Vec<Remote>, ServiceError> {
        let mut all: Vec<Remote> = Vec::new();
        let mut from = after;
        for _ in 0..MAX_PAGES {
            let page = self.queue(from, waiting).await?;
            let next = page.iter().map(Remote::updated).max().unwrap_or(from);
            let full = page.len() >= PAGE;
            all.extend(page);
            if !full || next <= from {
                break;
            }
            from = next;
        }
        all.sort_by(|a, b| a.ref_id.cmp(&b.ref_id));
        all.dedup_by(|a, b| a.ref_id == b.ref_id);
        Ok(all)
    }

    /// The report's whole record, as the service wrote it.
    ///
    /// # Errors
    /// A bad ref, the service's refusal or a transport failure.
    pub async fn report(&self, r: &str) -> Result<Value, ServiceError> {
        if !valid_ref(r) {
            return Err(ServiceError::Bad("that is not a report ref".into()));
        }
        let text = self.send(self.get(&format!("reports/{r}"))).await?.text().await.map_err(|e| ServiceError::Transport(e.without_url().to_string()))?;
        serde_json::from_str(&text).map_err(|e| ServiceError::Bad(format!("the report service answered something unexpected: {e}")))
    }

    /// The n-th evidence file, saved to a temporary file; its path and kind (`image`, `audio`, `video`).
    ///
    /// # Errors
    /// A bad ref or number, a type that is not opened, a file too big, or a failure.
    pub async fn evidence(&self, r: &str, n: u8) -> Result<(PathBuf, &'static str), ServiceError> {
        if !valid_ref(r) || n > 9 {
            return Err(ServiceError::Bad("that is not a report file".into()));
        }
        let res = self.send(self.get(&format!("reports/{r}/evidence/{n}"))).await?;
        let ctype = res.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or_default().to_owned();
        let (ext, kind) = evidence_type(&ctype).ok_or_else(|| ServiceError::Bad("that file type is not opened here".into()))?;
        if res.content_length().is_some_and(|l| l > MAX_FILE) {
            return Err(ServiceError::Bad("that file is too big".into()));
        }
        let bytes = res.bytes().await.map_err(|e| ServiceError::Transport(e.without_url().to_string()))?;
        if bytes.len() as u64 > MAX_FILE {
            return Err(ServiceError::Bad("that file is too big".into()));
        }
        let dir = std::env::temp_dir().join("kun-reports");
        std::fs::create_dir_all(&dir).map_err(|e| ServiceError::Bad(format!("temporary folder: {e}")))?;
        let path = dir.join(format!("{r}-{n}.{ext}"));
        std::fs::write(&path, &bytes).map_err(|e| ServiceError::Bad(format!("temporary file: {e}")))?;
        Ok((path, kind))
    }

    /// Records a decision. `Conflict` means a person decided first: the caller stops and leaves GitHub alone.
    ///
    /// # Errors
    /// A bad ref, a conflict, the service's refusal or a transport failure.
    pub async fn decide(&self, r: &str, body: &Value) -> Result<(), ServiceError> {
        if !valid_ref(r) {
            return Err(ServiceError::Bad("that is not a report ref".into()));
        }
        self.send(self.post(&format!("reports/{r}/decision")).json(body)).await.map(|_| ())
    }
}
