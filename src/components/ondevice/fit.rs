//! `ondevice::fit` — whether this computer can carry the 2B: one fixed decision is timed and the free memory is read.
//! The numbers are the brief's: over 15 s for one decision, or under about 3 GB of memory to spare, and the model is not
//! used here. The parsers are pure (and tested); the readers run one short command each, with a limit.

use std::time::Duration;

use serde::{Deserialize, Serialize};

pub const SLOW_MS: u64 = 15_000;
pub const MIN_FREE_MB: u64 = 3_000;
/// The one message every fit check decides, so two computers' times can be compared.
pub const FIXED_TEXT: &str = "a mother cannot see her son's homework";

/// What the check found; kept in `fit.json` beside the runner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Fit {
    /// The time of the fixed decision.
    pub ms: u64,
    /// The memory that could be used, when it could be read.
    pub free_mb: Option<u64>,
    /// False when this computer is not to use the model; `why` says which limit.
    pub ok: bool,
    /// `slow` or `memory`.
    pub why: Option<String>,
    /// The first fixed decision, which includes starting the server; `ms` is the second. Missing in older files.
    #[serde(default)]
    pub cold_ms: Option<u64>,
}

/// The verdict. Memory is judged first: a computer without room would also be slow, and "not enough memory" is the
/// more useful thing to tell the person.
#[must_use]
pub fn judge(ms: u64, free_mb: Option<u64>) -> Fit {
    let why = if free_mb.is_some_and(|f| f < MIN_FREE_MB) {
        Some("memory")
    } else if ms > SLOW_MS {
        Some("slow")
    } else {
        None
    };
    Fit { ms, free_mb, ok: why.is_none(), why: why.map(str::to_owned), cold_ms: None }
}

/// macOS: `sysctl -n kern.memorystatus_level hw.memsize` is the share of memory the system calls free (in percent, what
/// `memory_pressure` prints) and the total. Counting free + inactive pages instead says "2.9 GB" on a 16 GB Mac that is
/// working normally.
#[must_use]
pub fn parse_macos(out: &str) -> Option<u64> {
    let mut lines = out.lines().map(str::trim).filter(|l| !l.is_empty());
    let percent: u64 = lines.next()?.parse().ok()?;
    let total: u64 = lines.next()?.parse().ok()?;
    (percent <= 100).then(|| total / 1_048_576 * percent / 100)
}

/// Linux: `MemAvailable` of `/proc/meminfo`, in kB.
#[must_use]
pub fn parse_meminfo(text: &str) -> Option<u64> {
    let line = text.lines().find(|l| l.starts_with("MemAvailable:"))?;
    let kb: u64 = line.split_whitespace().nth(1)?.parse().ok()?;
    Some(kb / 1024)
}

/// Windows: `FreePhysicalMemory` (kB) from `Win32_OperatingSystem`.
#[must_use]
pub fn parse_windows(out: &str) -> Option<u64> {
    let kb: u64 = out.lines().map(str::trim).find(|l| !l.is_empty())?.parse().ok()?;
    Some(kb / 1024)
}

async fn run(program: &str, args: &[&str]) -> Option<String> {
    let mut cmd = tokio::process::Command::new(program);
    cmd.args(args).stdin(std::process::Stdio::null()).kill_on_drop(true);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let out = tokio::time::timeout(Duration::from_secs(5), cmd.output()).await.ok()?.ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// The memory this computer can give, in MB; `None` when it cannot be read (the check then rests on the time alone).
pub async fn free_mb() -> Option<u64> {
    if cfg!(target_os = "macos") {
        parse_macos(&run("sysctl", &["-n", "kern.memorystatus_level", "hw.memsize"]).await?)
    } else if cfg!(target_os = "linux") {
        parse_meminfo(&tokio::fs::read_to_string("/proc/meminfo").await.ok()?)
    } else if cfg!(windows) {
        parse_windows(&run("powershell", &["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory"]).await?)
    } else {
        None
    }
}

#[cfg(test)]
#[path = "fit_test.rs"]
mod tests;
