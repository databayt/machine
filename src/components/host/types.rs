use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// One reading of the computer. A missing number means this platform could not tell.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "host/types.ts")]
pub(super) struct HostReading {
    /// Free space on the home volume, in gigabytes.
    pub free_disk_gb: Option<f64>,
    /// 1 normal, 2 warning, 4 critical (the macOS memory pressure level); None elsewhere.
    pub memory_pressure: Option<u8>,
    /// Swap in use, in gigabytes.
    pub swap_used_gb: Option<f64>,
    /// Battery charge in percent while running on battery; None on AC or a desktop.
    pub battery_pct: Option<u8>,
    /// The agent process (claude, agy, opencode) using the most memory, if any runs.
    pub heaviest: Option<Heaviest>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "host/types.ts")]
pub(super) struct Heaviest {
    pub name: String,
    pub rss_mb: u32,
}

/// What is wrong with the computer, if anything. Empty `problems` means all is well.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "host/types.ts")]
pub(super) struct HostNotice {
    /// Any of `disk`, `memory`, `battery`.
    pub problems: Vec<String>,
    pub free_disk_gb: Option<f64>,
    pub battery_pct: Option<u8>,
    /// Named only when memory is among the problems.
    pub heaviest: Option<Heaviest>,
}

/// Turns holding the Mac awake right now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "host/types.ts")]
pub(super) struct AwakeState {
    pub turns: u32,
    pub holding: bool,
}
