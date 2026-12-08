use std::{future::Future, path::PathBuf, process::Stdio};

use tokio::process::Command;

use super::types::{Call, Program, RunOut, Runner};

/// Runs programs with no shell, found on the GUI-safe search dirs (a Finder-launched app has a bare PATH).
pub struct SystemRunner {
    pub cwd: PathBuf,
}

fn resolve_program(program: Program, dirs: &[PathBuf]) -> Result<PathBuf, String> {
    match program {
        Program::Bash => crate::terminal::bash_program().ok_or_else(|| "Git for Windows (Git Bash) is not installed".to_owned()),
        Program::Node => crate::driver::find_binary("node", dirs).ok_or_else(|| "Node.js is not installed".to_owned()),
        Program::PowerShell => {
            // powershell.exe sits in a fixed system folder; fall back to the name when SystemRoot is not set.
            let fixed = std::env::var_os("SystemRoot")
                .map(|root| PathBuf::from(root).join("System32/WindowsPowerShell/v1.0/powershell.exe"))
                .filter(|p| p.is_file());
            Ok(fixed.unwrap_or_else(|| PathBuf::from("powershell.exe")))
        }
    }
}

impl Runner for SystemRunner {
    fn run(&self, call: &Call) -> impl Future<Output = Result<RunOut, String>> + Send {
        let call = call.clone();
        let work_dir = self.cwd.clone();
        async move {
            let dirs = crate::driver::search_dirs();
            let program = resolve_program(call.program, &dirs)?;
            let mut cmd = crate::quiet::hidden(Command::new(program));
            cmd.args(&call.args)
                .current_dir(&work_dir)
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .kill_on_drop(true);
            if let Ok(path) = std::env::join_paths(&dirs) {
                cmd.env("PATH", path);
            }
            #[cfg(windows)]
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
            let out = tokio::time::timeout(call.timeout, cmd.output())
                .await
                .map_err(|_| format!("the script took more than {} s", call.timeout.as_secs()))?
                .map_err(|e| format!("could not run the script: {e}"))?;
            Ok(RunOut {
                code: out.status.code(),
                stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
                stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
            })
        }
    }
}
