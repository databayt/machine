use std::{future::Future, time::Duration};

use serde::Serialize;
use ts_rs::TS;

use crate::settings;

#[derive(Debug, thiserror::Error)]
pub enum ServerError {
    #[error("the time must be 5, 10, 15 or 30 minutes")]
    BadMinutes,
    #[error("kun's folder has a quote, backslash, dollar or backtick in its path; move it to a plain path first")]
    UnsafePath,
    #[error("could not find kun's folder: {0}")]
    NoKun(String),
    #[error("this kun has no server-mode script for this computer; update the kun checkout")]
    NoScript,
    #[error("the task runner needs a newer kun; update the kun checkout")]
    NoRunnerVerbs,
    #[error("another server-mode change is still running")]
    Busy,
    #[error("{0}")]
    Run(String),
    #[error("{0}")]
    Settings(String),
}

impl Serialize for ServerError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

impl From<settings::SettingsError> for ServerError {
    fn from(e: settings::SettingsError) -> Self {
        Self::Settings(e.to_string())
    }
}

/// The display time per power source, in minutes (null = unknown or not applicable).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "server/types.ts")]
pub struct DisplayMinutes {
    pub mains: Option<u32>,
    pub battery: Option<u32>,
}

/// What an apply would use now (the saved choice).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "server/types.ts")]
pub struct Wants {
    pub minutes: u32,
    pub message: bool,
}

/// One machine's server-mode state, read from the script's `status --json`. Anything unknown reads as the safe side.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "server/types.ts", rename_all = "camelCase")]
// The flags are the script's own contract (kun's status JSON); a state machine would hide them from the page.
#[allow(clippy::struct_excessive_bools)]
pub struct ServerStatus {
    pub os: String,
    /// False when this computer has no script, the script failed, or it says it cannot do this here.
    pub supported: bool,
    /// Server mode is set on this machine.
    pub applied: bool,
    pub display_minutes: DisplayMinutes,
    pub lock_message: bool,
    /// Whatever keeps the machine awake is armed.
    pub presence: bool,
    /// The machine's own before-state is saved, so an undo is exact.
    pub saved_before: bool,
    /// Power source in the script's words ("Battery Power", "AC Power").
    pub power: String,
    pub percent: Option<u32>,
    pub wants: Wants,
    /// Whether this system can set a lock-screen note. A script that does not say reads as yes.
    pub can_message: bool,
    /// One readable line when the state could not be read.
    pub error: Option<String>,
}

impl ServerStatus {
    /// The safe answer: nothing is claimed about this machine.
    #[must_use]
    pub fn unsupported(os: &str, error: Option<String>) -> Self {
        Self {
            os: os.to_owned(),
            supported: false,
            applied: false,
            display_minutes: DisplayMinutes::default(),
            lock_message: false,
            presence: false,
            saved_before: false,
            power: String::new(),
            percent: None,
            wants: Wants { minutes: 10, message: false },
            can_message: false,
            error,
        }
    }
}

/// The task runner's switch: kun's `dispatch/install.mjs status --json`. Unknown reads as off and unavailable.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "server/types.ts", rename_all = "camelCase")]
#[allow(clippy::struct_excessive_bools)]
pub struct RunnerStatus {
    /// This kun has the status, install and uninstall verbs and answered. False for an older kun.
    pub available: bool,
    pub supported: bool,
    pub installed: bool,
    pub loaded: bool,
    pub label: Option<String>,
    pub interval: Option<u32>,
    pub error: Option<String>,
}

impl RunnerStatus {
    #[must_use]
    pub fn unavailable(error: Option<String>) -> Self {
        Self { available: false, supported: false, installed: false, loaded: false, label: None, interval: None, error }
    }
}

/// The program a script runs under; the real runner finds it, tests only compare it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Program {
    Bash,
    PowerShell,
    Node,
}

/// One process to run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Call {
    pub program: Program,
    pub args: Vec<String>,
    pub timeout: Duration,
}

/// What a process answered. A timeout or a start failure is the runner's `Err`, not a code.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RunOut {
    pub code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
}

/// Runs one call. The real one spawns a process; tests use a recording fake.
pub trait Runner: Send + Sync {
    /// # Errors
    /// One readable line: the program is missing, it could not start, or it timed out.
    fn run(&self, call: &Call) -> impl Future<Output = Result<RunOut, String>> + Send;
}
