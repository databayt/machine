//! One macOS notification when a tick holds new reports. The words go in as `osascript` arguments, never into the script.

#[cfg(target_os = "macos")]
pub async fn held(count: usize) {
    use std::process::Stdio;

    if count == 0 {
        return;
    }
    let body = if count == 1 { "1 report needs you".to_owned() } else { format!("{count} reports need you") };
    let mut cmd = crate::quiet::hidden(tokio::process::Command::new("osascript"));
    cmd.args(["-e", "on run argv", "-e", "display notification (item 1 of argv) with title (item 2 of argv)", "-e", "end run"])
        .arg(body)
        .arg("Kun")
        .kill_on_drop(true)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let _ = tokio::time::timeout(std::time::Duration::from_secs(5), cmd.status()).await;
}

#[cfg(not(target_os = "macos"))]
#[allow(clippy::unused_async)] // same signature as the macOS notifier; nothing to await here
pub async fn held(_count: usize) {}
