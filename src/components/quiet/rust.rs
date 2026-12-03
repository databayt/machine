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
        self
    }
}

impl NoWindow for tokio::process::Command {
    fn no_window(&mut self) -> &mut Self {
        #[cfg(windows)]
        self.creation_flags(CREATE_NO_WINDOW);
        self
    }
}

/// `cmd`, set to start without a console window on Windows.
pub fn hidden<C: NoWindow>(mut cmd: C) -> C {
    cmd.no_window();
    cmd
}
