//! Starts kun's fix script for a taken report. The script has its own lock and picks the report itself, so nothing about the report
//! is passed to it. It runs detached (its own process group, no kill on drop, no wait) so it outlives the headless tick that began it.
//! When the script is not there the take still stands.

use std::{path::PathBuf, process::Stdio};

use tokio::process::Command;

use super::config::kun_script;

/// `~/kun/scripts/reports/fix.mjs`, when it exists.
#[must_use]
pub fn script() -> Option<PathBuf> {
    kun_script("scripts/reports/fix.mjs").filter(|p| p.is_file())
}

/// The argv of the run: the script, then `next`.
#[must_use]
pub fn argv(script: &std::path::Path) -> Vec<String> {
    vec![script.to_string_lossy().into_owned(), "next".to_owned()]
}

/// Starts `node fix.mjs next` and returns at once. A missing script, a missing node or a failed start is not an error: the report is
/// taken, and the next take (or a person) starts the fix.
pub fn start_fix() {
    let Some(script) = script() else { return };
    let dirs = crate::driver::search_dirs();
    let Some(node) = crate::driver::find_binary("node", &dirs) else { return };
    let mut cmd = crate::quiet::hidden(Command::new(node));
    cmd.env("PATH", crate::driver::run_path(&dirs)).args(argv(&script)).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).kill_on_drop(false);
    if let Some(root) = super::config::kun_script("").filter(|r| r.is_dir()) {
        cmd.current_dir(root);
    }
    #[cfg(unix)]
    cmd.process_group(0);
    #[cfg(windows)]
    {
        // DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW
        cmd.creation_flags(0x0000_0008 | 0x0000_0200 | 0x0800_0000);
    }
    if let Ok(mut child) = cmd.spawn() {
        // Reaps it in the app; in a headless run the process ends first and the script carries on alone.
        tokio::spawn(async move {
            let _ = child.wait().await;
        });
    }
}
