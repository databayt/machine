use std::{
    process::Stdio,
    sync::{
        Mutex, PoisonError,
        atomic::{AtomicBool, AtomicU8, Ordering},
    },
    time::Duration,
};

use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Command,
    sync::mpsc,
};

use crate::pool::params::Cmd;

const LOG_KEEP: usize = 3800;

// ---- running a child -----------------------------------------------------------------------------

/// Lowers a command's priority with a fixed prefix: `nice -n 10` on unix. (Windows sets a priority
/// class on the process instead, in [`exec`].)
#[must_use]
pub fn lowered(cmd: &Cmd) -> Cmd {
    if cfg!(unix) {
        let mut args = vec!["-n".to_owned(), "10".to_owned(), cmd.program.clone()];
        args.extend(cmd.args.iter().cloned());
        Cmd { program: "nice".into(), args }
    } else {
        cmd.clone()
    }
}

/// Why a run stopped before it finished.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Abort {
    /// kun said the job is no longer ours: stop and clean up.
    Server,
    /// The person came back: stop and release the job.
    Active,
}

#[derive(Debug, PartialEq, Eq)]
pub enum RunError {
    Aborted(Abort),
    Failed(String),
    /// An input link answered 403/404: release the job instead of failing it.
    InputMissing,
}

/// Shared between the run and its watcher.
#[derive(Default)]
pub struct Ctl {
    abort: AtomicU8,
    pub finished: AtomicBool,
    pub progress: Mutex<f64>,
    pub log: Mutex<String>,
}

impl Ctl {
    pub fn abort(&self, why: Abort) {
        let _ = self.abort.compare_exchange(0, if why == Abort::Server { 1 } else { 2 }, Ordering::SeqCst, Ordering::SeqCst);
    }

    #[must_use]
    pub fn aborted(&self) -> Option<Abort> {
        match self.abort.load(Ordering::SeqCst) {
            1 => Some(Abort::Server),
            2 => Some(Abort::Active),
            _ => None,
        }
    }

    pub fn set_progress(&self, p: f64) {
        *self.progress.lock().unwrap_or_else(PoisonError::into_inner) = p.clamp(0.0, 1.0);
    }

    #[must_use]
    pub fn progress(&self) -> f64 {
        *self.progress.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn note(&self, line: &str) {
        let mut log = self.log.lock().unwrap_or_else(PoisonError::into_inner);
        log.push_str(&line.chars().take(300).collect::<String>());
        log.push('\n');
        if log.len() > LOG_KEEP * 2 {
            let cut = log.len() - LOG_KEEP;
            let at = (cut..log.len()).find(|i| log.is_char_boundary(*i)).unwrap_or(0);
            *log = log[at..].to_string();
        }
    }

    #[must_use]
    pub fn log_tail(&self) -> String {
        let log = self.log.lock().unwrap_or_else(PoisonError::into_inner);
        let start = log.len().saturating_sub(LOG_KEEP);
        let at = (start..=log.len()).find(|i| log.is_char_boundary(*i)).unwrap_or(0);
        log[at..].to_owned()
    }
}

/// Forwards a pipe's lines. `\r` ends a line too: whisper and ffmpeg redraw progress in place.
async fn pump(pipe: impl tokio::io::AsyncRead + Unpin, tx: mpsc::UnboundedSender<String>) {
    let mut r = BufReader::new(pipe);
    let mut buf = Vec::new();
    loop {
        buf.clear();
        match r.read_until(b'\n', &mut buf).await {
            Ok(0) | Err(_) => return,
            Ok(_) => {
                for part in String::from_utf8_lossy(&buf).split(['\n', '\r']).filter(|p| !p.trim().is_empty()) {
                    if tx.send(part.to_owned()).is_err() {
                        return;
                    }
                }
            }
        }
    }
}

/// Runs one command to its end at low priority, feeding each output line to `on_line`. A cancel
/// (see [`Ctl::abort`]) kills the child. Dropped futures kill it too (`kill_on_drop`).
///
/// # Errors
/// [`RunError::Aborted`] on a cancel, [`RunError::Failed`] when it cannot start or exits non-zero.
pub async fn exec(cmd: &Cmd, ctl: &Ctl, mut on_line: impl FnMut(&str) + Send) -> Result<(), RunError> {
    let low = lowered(cmd);
    let mut c = crate::quiet::hidden(Command::new(&low.program));
    c.args(&low.args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    #[cfg(windows)]
    c.creation_flags(0x0000_4000 | 0x0800_0000); // BELOW_NORMAL_PRIORITY_CLASS | CREATE_NO_WINDOW
    let mut child = c.spawn().map_err(|e| RunError::Failed(format!("could not start {}: {e}", cmd.program)))?;
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    if let Some(r) = child.stdout.take() {
        tokio::spawn(pump(r, tx.clone()));
    }
    if let Some(r) = child.stderr.take() {
        tokio::spawn(pump(r, tx.clone()));
    }
    drop(tx);
    loop {
        tokio::select! {
            line = rx.recv() => match line {
                Some(l) => on_line(&l),
                None => break,
            },
            () = tokio::time::sleep(Duration::from_millis(250)) => {
                if let Some(a) = ctl.aborted() {
                    let _ = child.kill().await;
                    return Err(RunError::Aborted(a));
                }
            }
        }
    }
    let status = child.wait().await.map_err(|e| RunError::Failed(e.to_string()))?;
    if let Some(a) = ctl.aborted() {
        return Err(RunError::Aborted(a));
    }
    if status.success() { Ok(()) } else { Err(RunError::Failed(format!("{} exited with {status}", cmd.program))) }
}

/// A command's full output, for the one-shot reads (`ffprobe`, `blender --version`).
pub async fn capture(cmd: &Cmd, ctl: &Ctl) -> Option<String> {
    let mut text = String::new();
    exec(cmd, ctl, |l| {
        text.push_str(l);
        text.push('\n');
    })
    .await
    .ok()?;
    Some(text)
}
