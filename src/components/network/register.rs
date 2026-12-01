//! Self-registration: a machine with no token proves its GitHub login to kun and gets its own
//! bearer token back. The GitHub token comes from `gh auth token` (argv, no shell), goes in one
//! POST to `/api/machine/register`, and is dropped: it is never stored, logged or returned. Only
//! the machine token that kun answers with is kept, in the OS credential store.

use std::{future::Future, time::Duration};

use serde::{Deserialize, Serialize};

use super::api::ApiError;

const TIMEOUT: Duration = Duration::from_secs(15);

/// Why registering did not finish. The text is a stable code the page maps to words.
#[derive(Debug, thiserror::Error)]
pub enum RegisterError {
    /// `gh` is missing, or not signed in.
    #[error("gh_not_signed_in")]
    NoGh,
    /// kun asked GitHub and GitHub refused the token.
    #[error("bad_github_token")]
    BadGithubToken,
    /// The GitHub login has no machine profile at kun.
    #[error("no_profile")]
    NoProfile,
    /// kun is down or too busy.
    #[error("unreachable")]
    Unreachable,
    #[error("bad_answer")]
    BadAnswer,
    #[error("credential store: {0}")]
    Store(String),
}

/// The unauthenticated edge: one POST of the register body. `HttpApi` is the only real one.
pub trait Registrar: Send + Sync {
    /// # Errors
    /// On a non-2xx answer or a network failure.
    fn post_register(&self, body: String) -> impl Future<Output = Result<String, ApiError>> + Send;
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Body<'a> {
    github_token: &'a str,
    host: &'a str,
    os: &'a str,
}

#[derive(Deserialize)]
struct Registered {
    login: String,
    token: String,
}

/// `{"error":"no_profile"}` → the code; anything else → `None`.
fn code_of(body: &str) -> Option<String> {
    serde_json::from_str::<serde_json::Value>(body)
        .ok()?
        .get("error")?
        .as_str()
        .map(str::to_owned)
}

fn classify(e: ApiError) -> RegisterError {
    match e {
        ApiError::Status { status: 403, body } if code_of(&body).as_deref() == Some("no_profile") => {
            RegisterError::NoProfile
        }
        ApiError::Status { status: 401 | 403, .. } => RegisterError::BadGithubToken,
        ApiError::Decode(_) => RegisterError::BadAnswer,
        _ => RegisterError::Unreachable,
    }
}

/// Sends the GitHub token, and hands kun's machine token to `keep`. Returns the registered login.
///
/// # Errors
/// A [`RegisterError`] code; the GitHub token is in none of them.
pub async fn register_with(
    api: &impl Registrar,
    github_token: &str,
    host: &str,
    os: &str,
    keep: impl FnOnce(&str, &str) -> Result<(), String>,
) -> Result<String, RegisterError> {
    let body = serde_json::to_string(&Body { github_token, host, os }).map_err(|_| RegisterError::BadAnswer)?;
    let text = api.post_register(body).await.map_err(classify)?;
    let got: Registered = serde_json::from_str(&text).map_err(|_| RegisterError::BadAnswer)?;
    keep(&got.login, &got.token).map_err(RegisterError::Store)?;
    Ok(got.login)
}

/// A `gh auth token` answer as a token: one printable line, or nothing.
#[must_use]
pub fn clean_gh_token(out: &str) -> Option<String> {
    let t = out.trim();
    (!t.is_empty() && t.len() <= 500 && !t.chars().any(|c| c.is_control() || c.is_whitespace())).then(|| t.to_owned())
}

/// The signed-in `gh` account's token. `gh` is found like every other tool (the GUI's PATH is short).
///
/// # Errors
/// [`RegisterError::NoGh`] when `gh` is missing, signed out, too slow, or prints nothing usable.
pub async fn gh_token() -> Result<String, RegisterError> {
    let dirs = crate::driver::search_dirs();
    let bin = crate::driver::find_binary("gh", &dirs).ok_or(RegisterError::NoGh)?;
    let mut cmd = tokio::process::Command::new(bin);
    cmd.args(["auth", "token"])
        .env("PATH", crate::driver::run_path(&dirs))
        .env("GH_PROMPT_DISABLED", "1")
        .env("NO_COLOR", "1")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    let out = tokio::time::timeout(TIMEOUT, cmd.output())
        .await
        .map_err(|_| RegisterError::NoGh)?
        .map_err(|_| RegisterError::NoGh)?;
    if !out.status.success() {
        return Err(RegisterError::NoGh);
    }
    clean_gh_token(&String::from_utf8_lossy(&out.stdout)).ok_or(RegisterError::NoGh)
}

/// The machine's name on the network, for kun's records.
fn host_name() -> String {
    std::env::var("HOSTNAME")
        .or_else(|_| std::env::var("COMPUTERNAME"))
        .unwrap_or_default()
        .chars()
        .take(120)
        .collect()
}

/// The whole step against the real machine: `gh` token, POST, store the answer under the login saved in settings.
///
/// # Errors
/// See [`register_with`] and [`gh_token`].
pub async fn register_real(api: &impl Registrar) -> Result<String, RegisterError> {
    let gh = gh_token().await?;
    register_with(api, &gh, &host_name(), std::env::consts::OS, |_, token| super::token::save(token)).await
}
