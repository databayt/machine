//! support — the commands that read the doors and the help center: the `WhatsApp` chats on this Mac, the four doors, the guides,
//! the videos, the knowledge gaps and the user reports. All of them only read.

use std::process::Stdio;

use tokio::process::Command;

use super::{
    channels::channels_in,
    gaps::gaps_in,
    guides::{guides_in, videos_in},
    help_types::{Channel, Gap, HelpGuide, HelpVideo, Report},
    parse::parse_wa_chats,
    reader,
    types::{SupportError, WaChat},
};

/// `support_wa_chats` — this Mac's `WhatsApp` chats, most recent first, read-only from `WhatsApp` Desktop's
/// local database. Empty off macOS or when `WhatsApp` Desktop is not here; an error when macOS refuses
/// the read (Kun then needs Full Disk Access).
#[tauri::command]
pub(super) async fn support_wa_chats() -> Result<Vec<WaChat>, SupportError> {
    if !cfg!(target_os = "macos") {
        return Ok(Vec::new());
    }
    let Some(home) = dirs::home_dir() else {
        return Ok(Vec::new());
    };
    let db = home.join("Library/Group Containers/group.net.whatsapp.WhatsApp.shared/ChatStorage.sqlite");
    if !db.is_file() {
        return Ok(Vec::new());
    }
    let uri = format!("file:{}?mode=ro", db.display());
    let out = crate::quiet::hidden(Command::new("/usr/bin/sqlite3"))
        .args([
            "-separator",
            "\u{1f}",
            &uri,
            "SELECT Z_PK, ZPARTNERNAME, ZSESSIONTYPE FROM ZWACHATSESSION WHERE ZPARTNERNAME IS NOT NULL AND ZPARTNERNAME != '' AND ZSESSIONTYPE IN (0, 1) ORDER BY ZLASTMESSAGEDATE DESC LIMIT 300;",
        ])
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output()
        .await
        .map_err(|e| SupportError::Run(format!("sqlite3: {e}")))?;
    if !out.status.success() {
        return Err(SupportError::Run(String::from_utf8_lossy(&out.stderr).trim().chars().take(300).collect()));
    }
    Ok(parse_wa_chats(&String::from_utf8_lossy(&out.stdout)))
}

/// `support_channels` — the four doors of the support line: whether each works, what it got in the last day and its latest ten
/// messages (scrubbed and masked; no names or numbers).
#[tauri::command(async)]
pub(super) fn support_channels() -> Vec<Channel> {
    dirs::home_dir().map(|h| channels_in(&h, reader::now_secs())).unwrap_or_default()
}

/// `support_guides` — the help-center support guides (hogwarts `content/docs-{ar,en}/support`) and the videos their flows have.
#[tauri::command(async)]
pub(super) fn support_guides() -> Vec<HelpGuide> {
    dirs::home_dir().map(|h| guides_in(&h)).unwrap_or_default()
}

/// `support_videos` — the help videos of the hogwarts media manifest: poster, mp4 on the CDN and the guides that show each.
#[tauri::command(async)]
pub(super) fn support_videos() -> Vec<HelpVideo> {
    dirs::home_dir().map(|h| videos_in(&h)).unwrap_or_default()
}

/// `support_gaps` — the questions triage found no knowledge entry for, grouped, biggest first.
#[tauri::command(async)]
pub(super) fn support_gaps() -> Vec<Gap> {
    dirs::home_dir().map(|h| gaps_in(&h)).unwrap_or_default()
}

/// `support_reports` — the user reports on GitHub in one state: `open`, `accepted` or `fixing`. Read-only.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn support_reports(state: String) -> Result<Vec<Report>, SupportError> {
    super::reports::reports_of(&state).await
}
