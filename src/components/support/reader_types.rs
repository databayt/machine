use std::sync::atomic::{AtomicBool, Ordering};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

// ---------------------------------------------------------------------------------------------
// Health: what the loop wrote
// ---------------------------------------------------------------------------------------------

/// The last `WhatsApp` read, from `health.json`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct WhatsappHealth {
    pub ok: bool,
    /// `no-access`, `missing` or `error` when the read failed (a failure with no known reason reads as `error`); empty when it worked.
    pub reason: Option<String>,
    /// When the read ran (success or not). A tick can succeed with no new messages, so judge by this, not `lastMessageAt`.
    pub at: Option<String>,
    pub last_message_at: Option<String>,
}

/// The last inbox read, from `health.json`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct InboxHealth {
    pub ok: bool,
    /// `off`, `http` or `error` when it failed (an unknown reason reads as `error`); empty when it worked. `off` is not an error.
    pub reason: Option<String>,
    pub detail: String,
    pub at: Option<String>,
}

/// `health.json`; a part the file does not have is `None` (unknown).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Health {
    pub whatsapp: Option<WhatsappHealth>,
    pub inbox: Option<InboxHealth>,
}

// ---------------------------------------------------------------------------------------------
// Status: the one word
// ---------------------------------------------------------------------------------------------

/// Whether reading works, as one word.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "kebab-case")]
pub enum ReadStatus {
    /// A successful read within the last 20 minutes.
    Ok,
    /// macOS refused the read: Kun needs Full Disk Access.
    NoAccess,
    /// The setting is on and no successful read for over 20 minutes.
    Stale,
    /// The read, or the inbox, failed for another reason.
    Error,
    /// The setting is off (or this computer cannot read).
    Off,
    /// Nothing written yet.
    #[default]
    Unknown,
}

/// The one line the Support home may show about reading the school groups: only when reading needs a person.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "kebab-case")]
pub enum Notice {
    /// macOS refused the read: Kun needs Full Disk Access.
    NoAccess,
    /// Reading is on and the last good read is old.
    Stale,
    /// Reading is on and failing for another reason.
    Error,
}

impl Notice {
    /// What a status asks of the person: nothing when reading is off or cannot run here, or when it works.
    #[must_use]
    pub const fn of(status: ReadStatus, enabled: bool, available: bool) -> Option<Self> {
        if !enabled || !available {
            return None;
        }
        match status {
            ReadStatus::NoAccess => Some(Self::NoAccess),
            ReadStatus::Stale => Some(Self::Stale),
            ReadStatus::Error => Some(Self::Error),
            _ => None,
        }
    }
}

/// What the person set and what this computer can do.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Gates {
    /// "Read the school groups" is on.
    pub enabled: bool,
    /// Seconds since the epoch when it was turned on (0 when unknown).
    pub since: u64,
    /// macOS, the support scripts, `job-run.sh` and `WhatsApp`'s database are all here.
    pub available: bool,
}

/// What the desk and the jobs view show about reading.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Groups {
    /// The setting: "read the school groups".
    pub enabled: bool,
    /// This computer can read at all (macOS, the support scripts, `WhatsApp` Desktop); the switch shows only then.
    pub available: bool,
    pub status: ReadStatus,
    /// When the last successful `WhatsApp` read ran (empty when the last one failed or there is none).
    pub last_read_at: Option<String>,
    /// What the desk says about it, when reading needs a person.
    pub notice: Option<Notice>,
}

// ---------------------------------------------------------------------------------------------
// The setting: off by default, kept beside the app's other small files
// ---------------------------------------------------------------------------------------------

/// `~/.kun/machine/support.json`: `{"readGroups": false, "readGroupsSince": 0}`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Prefs {
    /// Read the school groups every 5 minutes. Off until a person turns it on.
    pub read_groups: bool,
    /// When it was turned on, seconds since the epoch.
    pub read_groups_since: u64,
}

// ---------------------------------------------------------------------------------------------
// One ingest at a time
// ---------------------------------------------------------------------------------------------

/// A one-at-a-time latch: whoever [`enter`](Gate::enter)s holds it until the guard drops.
#[derive(Debug, Default)]
pub struct Gate(AtomicBool);

/// Held while an ingest runs; dropping it lets the next one in.
#[derive(Debug)]
pub struct Entered<'a>(&'a Gate);

impl Gate {
    #[must_use]
    pub const fn new() -> Self {
        Self(AtomicBool::new(false))
    }

    /// `None` while another holder is in.
    pub fn enter(&self) -> Option<Entered<'_>> {
        self.0.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).ok().map(|_| Entered(self))
    }
}

impl Drop for Entered<'_> {
    fn drop(&mut self) {
        self.0.0.store(false, Ordering::Release);
    }
}

/// What one tick did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Tick {
    /// A condition did not hold (not macOS, no scripts, no `WhatsApp`, or the setting is off): nothing ran.
    Skipped,
    /// Another ingest was running: nothing ran.
    Busy,
    /// The ingest ran and finished.
    Ran,
    /// The ingest ran and failed; the message is for the log only.
    Failed(String),
}
