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
    /// The login asked for belongs to another GitHub account.
    #[error("login_taken")]
    LoginTaken,
    /// The GitHub account has no databayt repository yet (no invitation accepted).
    #[error("not_in_databayt")]
    NotInDatabayt,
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
    #[serde(skip_serializing_if = "str::is_empty")]
    login: &'a str,
    #[serde(skip_serializing_if = "str::is_empty")]
    department: &'a str,
    #[serde(skip_serializing_if = "str::is_empty")]
    name: &'a str,
    host: &'a str,
    os: &'a str,
}

/// Who this machine says it is: all of it optional, none of it proof (the GitHub token is the proof).
#[derive(Debug, Default, Clone)]
pub struct Identity {
    /// The login saved in settings; empty when there is none.
    pub login: String,
    /// The department chosen in settings; empty means the default.
    pub department: String,
    /// The display name from settings.
    pub name: String,
    pub host: String,
    pub os: String,
}

#[derive(Deserialize)]
struct Registered {
    login: String,
    token: String,
}

/// `{"error":"login_taken"}` → the code; anything else → `None`.
fn code_of(body: &str) -> Option<String> {
    serde_json::from_str::<serde_json::Value>(body)
        .ok()?
        .get("error")?
        .as_str()
        .map(str::to_owned)
}

fn classify(e: ApiError) -> RegisterError {
    match e {
        ApiError::Status { status: 409, body } if code_of(&body).as_deref() == Some("login_taken") => {
            RegisterError::LoginTaken
        }
        ApiError::Status { status: 403, body } if code_of(&body).as_deref() == Some("not_in_databayt") => {
            RegisterError::NotInDatabayt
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
    who: &Identity,
    keep: impl FnOnce(&str, &str) -> Result<(), String>,
) -> Result<String, RegisterError> {
    let body = serde_json::to_string(&Body {
        github_token,
        login: &who.login,
        department: &who.department,
        name: &who.name,
        host: &who.host,
        os: &who.os,
    }).map_err(|_| RegisterError::BadAnswer)?;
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
    let mut cmd = crate::quiet::hidden(tokio::process::Command::new(bin));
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

/// The whole step against the real machine: `gh` token, POST with what settings say, store the
/// answer. When kun names a different login than settings holds (a new machine, or a name taken
/// and replaced), the settings keep kun's.
///
/// # Errors
/// See [`register_with`] and [`gh_token`].
pub async fn register_real(api: &impl Registrar) -> Result<String, RegisterError> {
    // An own space is nobody's machine but the person's: kun is not told it exists.
    if crate::space::own() {
        return Err(RegisterError::NotInDatabayt);
    }
    let gh = gh_token().await?;
    let saved = crate::settings::load().unwrap_or_default();
    let who = Identity {
        login: saved.login.clone(),
        department: saved.department.clone(),
        name: saved.person.clone(),
        host: host_name(),
        os: std::env::consts::OS.to_owned(),
    };
    // Kept under the login kun answered with, not the one settings held: on a first run settings
    // hold none yet, and the heartbeat reads the token of the login saved just below (machine#32).
    let login = register_with(api, &gh, &who, |login, token| {
        let stored = super::token::store(&crate::profile::OsStore, login, token);
        super::token::forget();
        stored
    })
    .await?;
    if login != saved.login {
        let mut next = saved;
        next.login.clone_from(&login);
        // A failed save only means the next start asks again; the token is already kept.
        if let Err(e) = crate::settings::machine_dir()
            .and_then(|d| crate::settings::save_in(&d, next))
        {
            tracing::warn!("could not save the registered login: {e}");
        }
    }
    Ok(login)
}
