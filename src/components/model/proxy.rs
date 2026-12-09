use std::{path::PathBuf, time::Duration};

use super::{
    config::{FCC_PORT, OMNIROUTE_PORT},
    supervise::{self, Spec},
    types::Proxy,
};
use crate::driver::{command_for, search_dirs};

impl Proxy {
    #[must_use]
    pub fn name(self) -> &'static str {
        match self {
            Proxy::Fcc => "fcc",
            Proxy::OmniRoute => "omniroute",
        }
    }

    pub(super) fn title(self) -> &'static str {
        match self {
            Proxy::Fcc => "Free Claude Code",
            Proxy::OmniRoute => "OmniRoute",
        }
    }

    #[must_use]
    pub fn binary(self) -> &'static str {
        match self {
            Proxy::Fcc => "fcc-server",
            Proxy::OmniRoute => "omniroute",
        }
    }

    #[must_use]
    pub fn port(self) -> u16 {
        match self {
            Proxy::Fcc => FCC_PORT,
            Proxy::OmniRoute => OMNIROUTE_PORT,
        }
    }

    /// Only used when kun's service script is missing and the app starts `omniroute` itself.
    fn args(self) -> Vec<String> {
        match self {
            Proxy::Fcc => Vec::new(),
            Proxy::OmniRoute => vec!["serve".into(), "--headless".into()],
        }
    }

    /// Where the child runs. `OmniRoute` reads a `.env` from its working folder, so a bare start
    /// belongs in `~/.omniroute` (kun's service uses it), never in whatever folder the app was in.
    pub(super) fn cwd(self) -> Option<PathBuf> {
        match self {
            Proxy::Fcc => None,
            Proxy::OmniRoute => dirs::home_dir().map(|h| h.join(".omniroute")),
        }
    }

    pub(super) fn base_url(self) -> String {
        match self {
            Proxy::Fcc => format!("http://127.0.0.1:{FCC_PORT}"),
            Proxy::OmniRoute => format!("http://localhost:{OMNIROUTE_PORT}"),
        }
    }

    pub(super) fn spec(self, program: PathBuf) -> Spec {
        // An npm `.cmd` shim cannot be started with every argument: start the node script it wraps.
        let (program, lead) = if program.as_os_str().is_empty() { (program, Vec::new()) } else { command_for(&program) };
        let mut args: Vec<String> = lead.iter().map(|a| a.to_string_lossy().into_owned()).collect();
        args.extend(self.args());
        Spec {
            name: self.name().to_owned(),
            program,
            args,
            cwd: self.cwd(),
            env: vec![("PATH".into(), path_with_tools())],
            log: state_dir().join(format!("brain-{}.log", self.name())),
            port: self.port(),
            health_path: Some("/v1/models".into()),
        }
    }
}

/// The tool folders first, so a proxy started from a Finder launch still finds node or python.
fn path_with_tools() -> String {
    let mut dirs = search_dirs();
    dirs.dedup();
    std::env::join_paths(dirs)
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default()
}

fn state_dir() -> PathBuf {
    dirs::home_dir().unwrap_or_default().join(".claude/state")
}

impl Spec {
    pub(super) fn is_up(&self, timeout: Duration) -> bool {
        supervise::is_up(self, timeout)
    }
}
