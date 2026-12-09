//! Running a command line in the user's shell: output capture with a size cap, killing the whole process
//! group, and the handle a background command leaves behind.

use std::{
    path::Path,
    process::Stdio,
    sync::{Arc, Mutex},
    time::Duration,
};

use tokio::{
    io::{AsyncRead, AsyncReadExt},
    process::{Child, Command},
    sync::watch,
    task::JoinHandle,
};

use super::state::locked;

/// What a call may return of a command's output: this much, the start and the end of it.
pub const OUT_CAP: usize = 30_000;
const HEAD: usize = 15_000;
/// How much output a running command keeps in memory (the oldest is dropped past it).
const KEEP: usize = 4 * 1024 * 1024;

/// The output so far: the first bytes always, the latest bytes up to [`KEEP`].
#[derive(Default)]
pub struct Capture {
    head: Vec<u8>,
    all: Vec<u8>,
    base: u64,
}

impl Capture {
    pub fn push(&mut self, chunk: &[u8]) {
        if self.head.len() < HEAD {
            self.head.extend_from_slice(&chunk[..chunk.len().min(HEAD - self.head.len())]);
        }
        self.all.extend_from_slice(chunk);
        if self.all.len() > KEEP {
            let cut = self.all.len() - KEEP;
            self.all.drain(..cut);
            self.base += cut as u64;
        }
    }

    /// Total bytes seen so far.
    #[must_use]
    pub fn end(&self) -> u64 {
        self.base + self.all.len() as u64
    }

    /// Everything, or its start and end when it is longer than [`OUT_CAP`].
    #[must_use]
    pub fn render(&self) -> String {
        if self.base == 0 {
            return squeeze(&self.all);
        }
        let tail = &self.all[self.all.len() - (OUT_CAP - HEAD)..];
        join(&self.head[..HEAD], tail, self.end() - OUT_CAP as u64)
    }

    /// The text after byte `cursor` (squeezed the same way) and the new cursor.
    #[must_use]
    pub fn since(&self, cursor: u64) -> (String, u64) {
        let from = usize::try_from(cursor.saturating_sub(self.base)).unwrap_or(0).min(self.all.len());
        let lost = self.base.saturating_sub(cursor);
        let mut text = squeeze(&self.all[from..]);
        if lost > 0 {
            text = format!("[{lost} bytes were dropped before this]\n{text}");
        }
        (text, self.end())
    }
}

fn squeeze(bytes: &[u8]) -> String {
    if bytes.len() <= OUT_CAP {
        return String::from_utf8_lossy(bytes).into_owned();
    }
    join(&bytes[..HEAD], &bytes[bytes.len() - (OUT_CAP - HEAD)..], (bytes.len() - OUT_CAP) as u64)
}

fn join(head: &[u8], tail: &[u8], omitted: u64) -> String {
    format!("{}\n[... {omitted} bytes of output left out ...]\n{}", String::from_utf8_lossy(head), String::from_utf8_lossy(tail))
}

/// `$SHELL -lc <line>` (or `/bin/sh`), `cmd /C <line>` on Windows; its own process group, no stdin, output piped.
/// `env` is added to what the process inherits (the run's own variables, never the app's).
#[must_use]
pub fn command(line: &str, cwd: &Path, env: &[(String, String)]) -> Command {
    #[cfg(windows)]
    let mut cmd = {
        let mut c = Command::new("cmd");
        c.arg("/C").arg(line);
        c.creation_flags(0x0800_0000 | 0x0000_0200); // no console window, own process group
        c
    };
    #[cfg(not(windows))]
    let mut cmd = {
        let shell = std::env::var("SHELL").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "/bin/sh".into());
        let mut c = Command::new(shell);
        c.arg("-lc").arg(line).process_group(0);
        c
    };
    cmd.envs(env.iter().map(|(k, v)| (k, v)));
    cmd.current_dir(cwd).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    cmd
}

/// Kills the process and everything it started (its group on Unix, its tree on Windows).
pub async fn kill_group(pid: u32) {
    #[cfg(windows)]
    let mut cmd = {
        let mut c = Command::new("taskkill");
        c.args(["/PID", &pid.to_string(), "/T", "/F"]);
        c
    };
    #[cfg(not(windows))]
    let mut cmd = {
        let mut c = Command::new("/bin/sh");
        // No `--`: dash (Ubuntu's /bin/sh) reads it as a pid and kills nothing; `-<pid>` after the signal is the group.
        c.args(["-c", &format!("kill -KILL -{pid}")]);
        c
    };
    let _ = cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status().await;
}

/// Copies a pipe into the capture until it closes.
pub fn pump<R: AsyncRead + Unpin + Send + 'static>(mut r: R, cap: Arc<Mutex<Capture>>) -> JoinHandle<()> {
    tokio::spawn(async move {
        let mut buf = vec![0u8; 8192];
        while let Ok(n) = r.read(&mut buf).await {
            if n == 0 {
                break;
            }
            locked(&cap).push(&buf[..n]);
        }
    })
}

/// Starts both pumps for a spawned child.
pub fn pump_all(child: &mut Child, cap: &Arc<Mutex<Capture>>) -> Vec<JoinHandle<()>> {
    let mut v = Vec::new();
    if let Some(o) = child.stdout.take() {
        v.push(pump(o, Arc::clone(cap)));
    }
    if let Some(e) = child.stderr.take() {
        v.push(pump(e, Arc::clone(cap)));
    }
    v
}

/// Waits a moment for the pumps to drain what the process wrote, then stops them (a grandchild that kept the
/// pipe open must not hold the call).
pub async fn drain(pumps: Vec<JoinHandle<()>>, grace: Duration) {
    for mut p in pumps {
        if tokio::time::timeout(grace, &mut p).await.is_err() {
            p.abort();
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Running,
    Exited(Option<i32>),
    Killed,
}

/// A command left running in the background.
pub struct Shell {
    pub pid: u32,
    pub out: Arc<Mutex<Capture>>,
    pub cursor: Mutex<u64>,
    pub status: Arc<Mutex<Status>>,
    /// Sending `true` (or dropping this) kills the command.
    pub kill: watch::Sender<bool>,
}

/// Starts `line` in the background; the returned shell is what `bash_output` and `kill_shell` use.
///
/// # Errors
/// The I/O error when the command cannot be started.
pub fn spawn_background(line: &str, cwd: &Path, env: &[(String, String)]) -> std::io::Result<Arc<Shell>> {
    let mut child = command(line, cwd, env).spawn()?;
    let pid = child.id().unwrap_or(0);
    let out = Arc::new(Mutex::new(Capture::default()));
    let pumps = pump_all(&mut child, &out);
    let status = Arc::new(Mutex::new(Status::Running));
    let (kill, mut kill_rx) = watch::channel(false);
    let st = Arc::clone(&status);
    tokio::spawn(async move {
        let end = tokio::select! {
            r = child.wait() => Status::Exited(r.ok().and_then(|s| s.code())),
            _ = kill_rx.changed() => {
                kill_group(pid).await;
                let _ = child.start_kill();
                let _ = child.wait().await;
                Status::Killed
            }
        };
        drain(pumps, Duration::from_millis(500)).await;
        *locked(&st) = end;
    });
    Ok(Arc::new(Shell { pid, out, cursor: Mutex::new(0), status, kill }))
}
