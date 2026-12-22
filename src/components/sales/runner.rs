//! The sales runner's decisions: who may run the school outreach on this computer, what holds a run back, what the child
//! process gets and what is remembered. No processes and no network here (`runner_run.rs` has those).

use std::{
    fs,
    path::{Path, PathBuf},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::repos::CodeState;

pub(super) const FIRST_RUN: Duration = Duration::from_mins(1);
pub(super) const EVERY: Duration = Duration::from_mins(3);
pub(super) const RUN_LIMIT: Duration = Duration::from_mins(15);
pub(super) const FF_EVERY: Duration = Duration::from_mins(30);
/// Both computers must run the same code in these, or the approval hashes differ.
pub(super) const SAME_CODE: [&str; 3] = ["scripts/funnel", "src/lib/funnel", "src/components/sales-agent/funnel.json"];
const CRM_URL: &str = "https://crm-api.databayt.org";
const STATE_FILE: &str = "sales-runner.json";
const ON_FILE: &str = "sales-runner-on";

/// Why a run was held back. The screen has its own words for each (`runner-config.ts`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "sales/runner-types.ts")]
pub(super) enum Hold {
    NotWindows,
    SwitchedOff,
    NoRight,
    NoCheckout,
    NoModules,
    NoNode,
    NoToken,
    NoCrmKey,
    NoMailbox,
    CodeUnknown,
    CodeChanged,
    CodeDiffers,
    CouldNotStart,
}

impl Hold {
    /// The reason in plain English, for the terminal.
    pub(super) fn english(self) -> &'static str {
        match self {
            Self::NotWindows => "only a Windows computer sends by itself (on the Mac, launchd does)",
            Self::SwitchedOff => "sending is switched off on this computer",
            Self::NoRight => "this person's machine profile does not have \"sales\": \"run\"",
            Self::NoCheckout => "the hogwarts checkout was not found",
            Self::NoModules => "the hogwarts checkout has no installed packages (run pnpm install in it)",
            Self::NoNode => "node was not found",
            Self::NoToken => "this computer is not signed in to kun",
            Self::NoCrmKey => "the CRM key is not set on this computer",
            Self::NoMailbox => "sales@databayt.org is not connected in Kun",
            Self::CodeUnknown => "could not check that the hogwarts code is current",
            Self::CodeChanged => "the hogwarts checkout has local changes in the sending code",
            Self::CodeDiffers => "the hogwarts checkout has older or different sending code than GitHub",
            Self::CouldNotStart => "the run could not be started",
        }
    }
}

/// What this computer remembers of its runs. Times are milliseconds since 1970. No output of the scripts.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", default)]
#[ts(export, export_to = "sales/runner-types.ts")]
pub(super) struct LastRun {
    #[ts(type = "number | null")]
    pub started_at: Option<u64>,
    /// Empty while a run goes on (or when the app closed during it).
    #[ts(type = "number | null")]
    pub ended_at: Option<u64>,
    pub exit: Option<i32>,
    /// The run was killed at its time limit.
    pub timed_out: bool,
    /// Why the latest turn did not run; empty after one that did.
    pub held: Option<Hold>,
}

/// What `sales_runner` answers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/runner-types.ts")]
pub(super) struct SalesRunner {
    /// A Windows computer whose person has the right.
    pub allowed: bool,
    /// The person switched it on.
    pub on: bool,
    pub last: LastRun,
}

/// The secrets a run needs. No `Debug`: they must never be printed.
#[derive(Clone)]
pub(super) struct Secrets {
    pub(super) token: String,
    pub(super) crm_key: String,
    pub(super) mail_password: String,
}

/// What the gates ask about this computer, so each can be faked. Asked in order; the first "no" ends it.
pub(super) trait Computer {
    fn windows(&self) -> bool;
    fn switched_on(&self) -> bool;
    /// The login, when the person has the right.
    fn runner_login(&self) -> Option<String>;
    fn checkout(&self) -> Option<PathBuf>;
    fn has_modules(&self, checkout: &Path) -> bool;
    fn node(&self) -> Option<PathBuf>;
    fn token(&self) -> Option<String>;
    fn crm_key(&self) -> Option<String>;
    fn mail_password(&self) -> Option<String>;
}

/// Everything a run needs, once every gate but the code's has passed.
pub(super) struct Ready {
    pub(super) login: String,
    pub(super) checkout: PathBuf,
    pub(super) node: PathBuf,
    pub(super) secrets: Secrets,
}

/// The local gates. A dry run sends nothing, so it may run off Windows and while switched off; everything else holds it too.
pub(super) fn gates(c: &impl Computer, dry: bool) -> Result<Ready, Hold> {
    if !dry && !c.windows() {
        return Err(Hold::NotWindows);
    }
    if !dry && !c.switched_on() {
        return Err(Hold::SwitchedOff);
    }
    let login = c.runner_login().ok_or(Hold::NoRight)?;
    let checkout = c.checkout().ok_or(Hold::NoCheckout)?;
    if !c.has_modules(&checkout) {
        return Err(Hold::NoModules);
    }
    let node = c.node().ok_or(Hold::NoNode)?;
    let token = c.token().ok_or(Hold::NoToken)?;
    let crm_key = c.crm_key().ok_or(Hold::NoCrmKey)?;
    let mail_password = c.mail_password().ok_or(Hold::NoMailbox)?;
    Ok(Ready { login, checkout, node, secrets: Secrets { token, crm_key, mail_password } })
}

/// What the checkout's state says about running.
pub(super) fn judge(state: Option<CodeState>) -> Result<(), Hold> {
    match state {
        None => Err(Hold::CodeUnknown),
        Some(s) if s.dirty => Err(Hold::CodeChanged),
        Some(s) if s.differs => Err(Hold::CodeDiffers),
        Some(_) => Ok(()),
    }
}

/// Whether to try a fast-forward now: there is something to take and the last try is old enough.
pub(super) fn may_fast_forward(state: CodeState, since_last: Option<Duration>) -> bool {
    state.behind && since_last.is_none_or(|d| d >= FF_EVERY)
}

/// The child's arguments: never a secret.
pub(super) fn args(dry: bool) -> [&'static str; 2] {
    ["scripts/funnel/clock.mjs", if dry { "--dry" } else { "--tick" }]
}

/// What is added to the child's environment, and only there.
pub(super) fn child_env(login: &str, s: &Secrets) -> [(&'static str, String); 7] {
    [
        ("KUN_MACHINE_TOKEN", s.token.clone()),
        ("TWENTY_API_KEY", s.crm_key.clone()),
        ("TWENTY_API_URL", CRM_URL.to_owned()),
        ("SALES_SMTP_PASSWORD", s.mail_password.clone()),
        ("SALES_SHARED", "1".to_owned()),
        ("FUNNEL_TRANSPORT", "smtp".to_owned()),
        ("KUN_LOGIN", login.to_owned()),
    ]
}

/// `text` without the secrets, should a script ever print one.
pub(super) fn redact(text: &str, s: &Secrets) -> String {
    [&s.token, &s.crm_key, &s.mail_password].iter().filter(|v| v.len() >= 4).fold(text.to_owned(), |t, v| t.replace(v.as_str(), "***"))
}

/// A missing or damaged file is no run yet.
pub(super) fn load(dir: &Path) -> LastRun {
    fs::read(dir.join(STATE_FILE)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

/// Best effort: a disk that refuses must not stop the outreach.
pub(super) fn save(dir: &Path, last: &LastRun) {
    let Ok(bytes) = serde_json::to_vec_pretty(last) else { return };
    let tmp = dir.join(format!("{STATE_FILE}.tmp"));
    if let Err(e) = fs::create_dir_all(dir).and_then(|()| fs::write(&tmp, bytes)).and_then(|()| fs::rename(&tmp, dir.join(STATE_FILE))) {
        tracing::warn!("sales runner: could not keep the last run: {e}");
    }
}

/// Off until the person switches it on: a computer that just got the right does its dry run first. The choice is a file of
/// its own, so a run writing its result cannot undo it.
pub(super) fn switched_on(dir: &Path) -> bool {
    dir.join(ON_FILE).exists()
}

pub(super) fn set_switch(dir: &Path, on: bool) -> std::io::Result<()> {
    if on {
        fs::create_dir_all(dir)?;
        return fs::write(dir.join(ON_FILE), b"");
    }
    match fs::remove_file(dir.join(ON_FILE)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}
