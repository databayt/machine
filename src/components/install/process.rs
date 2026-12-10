use std::{
    path::PathBuf,
    process::Stdio,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use tauri::{AppHandle, Runtime};
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Command,
    sync::mpsc,
};

use super::{config::TAIL_LINES, parse::parse_line, repair::Hub, run::publish_from, validation::clip};

/// How a process ended.
pub(super) struct Ended {
    pub(super) success: bool,
    pub(super) code: Option<i32>,
    /// The last lines that were not contract lines.
    pub(super) tail: String,
}
/// Kills a child's whole process group when dropped before the child ended: a cancel or a timeout that
/// drops the run must not leave the script's own children (a `curl`, a `sleep` loop, an installer) behind.
struct GroupKill(Option<u32>);

impl GroupKill {
    fn disarm(&mut self) {
        self.0 = None;
    }
}

impl Drop for GroupKill {
    fn drop(&mut self) {
        let Some(pid) = self.0 else { return };
        kill_group(pid);
    }
}
/// The program and arguments that end the group led by `pid` (it is its own group: `process_group(0)`).
#[must_use]
pub fn kill_group_command(pid: u32, hard: bool) -> (&'static str, Vec<String>) {
    if cfg!(windows) {
        ("taskkill", vec!["/PID".to_owned(), pid.to_string(), "/T".to_owned(), "/F".to_owned()])
    } else {
        ("kill", vec!["-s".to_owned(), if hard { "KILL" } else { "TERM" }.to_owned(), "--".to_owned(), format!("-{pid}")])
    }
}
fn kill_group(pid: u32) {
    let run = move |hard: bool| {
        let (program, args) = kill_group_command(pid, hard);
        let _ = crate::quiet::hidden(std::process::Command::new(program)).args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
    };
    run(false);
    if !cfg!(windows) {
        // What ignored the polite signal goes a moment later; nothing waits for it.
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(2));
            run(true);
        });
    }
}
/// Runs `program args…` with stdin null, in its own process group, calling `on_line` for every stdout and stderr line.
/// The child (and its group) dies with the future, so a cancel or a timeout that drops it stops all of it.
pub(super) async fn run_lines(program: &str, args: &[String], mut on_line: impl FnMut(&str) -> bool + Send) -> Result<Ended, String> {
    let _busy = crate::health::busy();
    let mut cmd = crate::quiet::hidden(Command::new(program));
    cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    #[cfg(unix)]
    cmd.process_group(0);
    let mut child = cmd.spawn().map_err(|e| format!("Could not start {program}: {e}"))?;
    let mut group = GroupKill(child.id());
    let (tx, mut rx) = mpsc::channel::<String>(256);
    if let Some(out) = child.stdout.take() {
        let tx = tx.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(out).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if tx.send(line).await.is_err() {
                    break;
                }
            }
        });
    }
    if let Some(err) = child.stderr.take() {
        let tx = tx.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(err).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if tx.send(line).await.is_err() {
                    break;
                }
            }
        });
    }
    drop(tx);
    let mut tail: Vec<String> = Vec::new();
    while let Some(line) = rx.recv().await {
        if !on_line(&line) && !line.trim().is_empty() {
            tail.push(clip(&line, 300));
            if tail.len() > TAIL_LINES {
                tail.remove(0);
            }
        }
    }
    let status = child.wait().await.map_err(|e| e.to_string())?;
    group.disarm();
    Ok(Ended { success: status.success(), code: status.code(), tail: tail.join("\n") })
}
/// Splits a growing log into whole lines: bytes of an unfinished last line wait for the rest.
#[derive(Debug, Default)]
pub struct LogTail {
    partial: String,
}

impl LogTail {
    pub fn feed(&mut self, chunk: &str) -> Vec<String> {
        self.partial.push_str(chunk);
        let mut out = Vec::new();
        while let Some(i) = self.partial.find('\n') {
            out.push(self.partial[..i].trim_end_matches('\r').to_owned());
            self.partial.drain(..=i);
        }
        out
    }

    /// The unfinished last line, at the end of the log.
    pub fn finish(&mut self) -> Option<String> {
        let rest = std::mem::take(&mut self.partial);
        (!rest.trim().is_empty()).then_some(rest)
    }
}
/// Follows the root run's log until `done`, publishing every contract line as it appears; returns the last
/// lines that were not contract lines (for an error message).
pub(super) async fn tail_log<R: Runtime>(app: AppHandle<R>, log: PathBuf, done: Arc<AtomicBool>, hub: Arc<Hub<R>>) -> String {
    use tokio::io::{AsyncReadExt, AsyncSeekExt};
    let mut offset: u64 = 0;
    let mut tail = LogTail::default();
    let mut other: Vec<String> = Vec::new();
    let mut handle = |line: &str| {
        hub.log(line);
        match parse_line(line) {
            Some(e) => {
                hub.on_event(&e);
                publish_from(&app, "privileged", &e);
            }
            None if !line.trim().is_empty() => {
                other.push(clip(line, 300));
                if other.len() > TAIL_LINES {
                    other.remove(0);
                }
            }
            None => {}
        }
    };
    loop {
        let last = done.load(Ordering::SeqCst);
        if let Ok(mut f) = tokio::fs::File::open(&log).await
            && f.seek(std::io::SeekFrom::Start(offset)).await.is_ok()
        {
            let mut buf = Vec::new();
            if f.take(1 << 20).read_to_end(&mut buf).await.is_ok() {
                offset += buf.len() as u64;
                for line in tail.feed(&String::from_utf8_lossy(&buf)) {
                    handle(&line);
                }
            }
        }
        if last {
            if let Some(rest) = tail.finish() {
                handle(&rest);
            }
            break;
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    other.join("\n")
}
