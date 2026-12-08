//! Child processes that never open a console window on Windows.
//!
//! Machine is a GUI app: on Windows every console program it starts (git, gh, node, bash, …) gets
//! a console window of its own unless it is created with `CREATE_NO_WINDOW`. Ali's laptop showed a
//! stack of black git and gh windows on every launch (12-03). Wrap each `Command::new` in
//! [`hidden`]; elsewhere it changes nothing. A console the person is meant to see (the setup
//! fixer's PowerShell) is the one exception and does not use it.

/// `CREATE_NO_WINDOW`: the child runs without a console window.
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// A command that can be told to start without a console window.
pub trait NoWindow {
    fn no_window(&mut self) -> &mut Self;
}

impl NoWindow for std::process::Command {
    fn no_window(&mut self) -> &mut Self {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            self.creation_flags(CREATE_NO_WINDOW);
        }
        if let Some(v) = node_options() {
            self.env("NODE_OPTIONS", v);
        }
        self
    }
}

impl NoWindow for tokio::process::Command {
    fn no_window(&mut self) -> &mut Self {
        #[cfg(windows)]
        self.creation_flags(CREATE_NO_WINDOW);
        if let Some(v) = node_options() {
            self.env("NODE_OPTIONS", v);
        }
        self
    }
}

/// `cmd`, set to start without a console window on Windows.
pub fn hidden<C: NoWindow>(mut cmd: C) -> C {
    cmd.no_window();
    cmd
}

/// The node preload that makes `windowsHide` the default for every `child_process` call.
const NODE_HIDE: &str = include_str!("windows-hide.cjs");

/// `NODE_OPTIONS` with `--require <hook>` added to what was there (`None` when it is already present).
/// Forward slashes and double quotes: node's option parser takes a quoted path with spaces, and a
/// backslash inside quotes would be read as an escape.
#[must_use]
pub fn node_options_with(existing: Option<&str>, hook: &std::path::Path) -> Option<String> {
    let path = hook.to_string_lossy().replace('\\', "/");
    let flag = format!("--require \"{path}\"");
    match existing.map(str::trim).filter(|e| !e.is_empty()) {
        Some(e) if e.contains(&path) => None,
        Some(e) => Some(format!("{e} {flag}")),
        None => Some(flag),
    }
}

/// On Windows, the `NODE_OPTIONS` every child this app starts gets: the preload that hides the console
/// windows of what node runs, carried by the inherited environment to every generation below. A
/// background job node starts `detached` has no console, and Windows ignores `CREATE_NO_WINDOW` next to
/// `DETACHED_PROCESS`, so without it each `gh`/`git`/`bash` the job ran opened a black window. Written
/// once, on first use, to the local app-data folder; `None` (node runs as before) when it cannot be.
static NODE_OPTIONS: std::sync::LazyLock<Option<String>> = std::sync::LazyLock::new(|| {
    let dir = dirs::data_local_dir()?.join("Kun");
    let hook = dir.join("windows-hide.cjs");
    if std::fs::read_to_string(&hook).ok().as_deref() != Some(NODE_HIDE) {
        std::fs::create_dir_all(&dir).ok()?;
        std::fs::write(&hook, NODE_HIDE).ok()?;
    }
    let existing = std::env::var("NODE_OPTIONS").ok();
    Some(node_options_with(existing.as_deref(), &hook).unwrap_or_else(|| existing.unwrap_or_default()))
});

/// The `NODE_OPTIONS` value for a hidden child, on Windows only.
fn node_options() -> Option<&'static str> {
    if cfg!(windows) { NODE_OPTIONS.as_deref() } else { None }
}

#[cfg(test)]
mod tests {
    use super::node_options_with;
    use std::path::Path;

    #[test]
    fn node_options_adds_the_hook_once_and_keeps_what_was_there() {
        let hook = Path::new(r"C:\Users\Ali Ahmed\AppData\Local\Kun\windows-hide.cjs");
        let flag = "--require \"C:/Users/Ali Ahmed/AppData/Local/Kun/windows-hide.cjs\"";
        assert_eq!(node_options_with(None, hook).as_deref(), Some(flag));
        assert_eq!(node_options_with(Some("  "), hook).as_deref(), Some(flag));
        assert_eq!(
            node_options_with(Some("--max-old-space-size=4096"), hook),
            Some(format!("--max-old-space-size=4096 {flag}"))
        );
        assert_eq!(node_options_with(Some(flag), hook), None);
    }
}
