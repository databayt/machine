use std::{
    collections::{HashMap, VecDeque},
    io::Write,
    sync::{Mutex, MutexGuard, PoisonError},
    time::{SystemTime, UNIX_EPOCH},
};

use portable_pty::{ChildKiller, MasterPty};
use tauri::{AppHandle, Emitter, Manager, Runtime};

use super::{
    config::{MAX_WRITE_BYTES, SCROLLBACK_BYTES},
    plan::Plan,
    types::{SessionInfo, TerminalError, TerminalList},
    validation::clean_name,
};

pub(super) fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

/// A bounded byte buffer: the newest `cap` bytes, plus how many bytes ever went through.
#[derive(Debug)]
pub(crate) struct Ring {
    buf: VecDeque<u8>,
    total: u64,
    cap: usize,
}

impl Ring {
    pub(crate) fn new(cap: usize) -> Self {
        Self { buf: VecDeque::new(), total: 0, cap }
    }

    /// Appends, dropping the oldest bytes past the cap. Returns the new total.
    pub(crate) fn push(&mut self, bytes: &[u8]) -> u64 {
        self.total += bytes.len() as u64;
        if bytes.len() >= self.cap {
            self.buf.clear();
            self.buf.extend(&bytes[bytes.len() - self.cap..]);
        } else {
            self.buf.extend(bytes);
            let over = self.buf.len().saturating_sub(self.cap);
            if over > 0 {
                self.buf.drain(..over);
            }
        }
        self.total
    }

    pub(crate) fn snapshot(&self) -> Vec<u8> {
        self.buf.iter().copied().collect()
    }

    pub(crate) fn total(&self) -> u64 {
        self.total
    }
}

/// The pty ends of a live session.
pub(super) struct Io {
    pub(super) master: Box<dyn MasterPty + Send>,
    pub(super) writer: Box<dyn Write + Send>,
    pub(super) killer: Box<dyn ChildKiller + Send + Sync>,
    /// A live terminal ends with the app, so a silent update waits until it is closed.
    pub(super) _busy: crate::health::Busy,
}

impl Io {
    pub(super) fn kill(&mut self) {
        let _ = self.killer.kill();
    }
}

pub(super) struct Session {
    info: SessionInfo,
    default_name: String,
    ring: Ring,
    pub(super) io: Option<Io>,
}

/// The open sessions, in tab order. No pty knowledge beyond holding the ends: all of it is
/// testable with `io: None`.
#[derive(Default)]
pub(crate) struct Registry {
    order: Vec<String>,
    pub(super) by_id: HashMap<String, Session>,
    active: Option<String>,
    next: u64,
    window: bool,
}

impl Registry {
    pub(crate) fn len(&self) -> usize {
        self.by_id.len()
    }

    pub(crate) fn contains(&self, id: &str) -> bool {
        self.by_id.contains_key(id)
    }

    /// A free id of our own (`t1`, `t2`, …).
    pub(crate) fn fresh_id(&mut self) -> String {
        loop {
            self.next += 1;
            let id = format!("t{}", self.next);
            if !self.contains(&id) {
                return id;
            }
        }
    }

    /// `base`, else `base 2`, `base 3`… the first not used by an open tab.
    pub(crate) fn unique_name(&self, base: &str) -> String {
        let taken = |n: &str| self.by_id.values().any(|s| s.info.name == n);
        if !taken(base) {
            return base.to_owned();
        }
        (2..=10_000).map(|n| format!("{base} {n}")).find(|n| !taken(n)).unwrap_or_else(|| base.to_owned())
    }

    /// Adds a session at the end and makes it the active one. The caller has checked the cap and the id.
    pub(super) fn add(&mut self, id: String, plan: &Plan, io: Option<Io>) -> SessionInfo {
        let name = self.unique_name(&plan.base);
        let info = SessionInfo {
            id: id.clone(),
            name: name.clone(),
            lane: plan.lane.clone(),
            cwd: plan.cwd.to_string_lossy().into_owned(),
            created_at: now_ms(),
            alive: io.is_some(),
            origin: None,
            task: None,
        };
        self.by_id.insert(id.clone(), Session { info: info.clone(), default_name: name, ring: Ring::new(SCROLLBACK_BYTES), io });
        self.order.push(id.clone());
        self.active = Some(id);
        info
    }

    /// Records where a just-added session came from.
    pub(super) fn link(&mut self, id: &str, origin: Option<String>, task: Option<String>) {
        if let Some(s) = self.by_id.get_mut(id) {
            s.info.origin = origin;
            s.info.task = task;
        }
    }

    /// Renames; an empty name falls back to the default one.
    pub(crate) fn rename(&mut self, id: &str, raw: &str) -> Result<(), TerminalError> {
        let s = self.by_id.get_mut(id).ok_or(TerminalError::Gone)?;
        let name = clean_name(raw);
        s.info.name = if name.is_empty() { s.default_name.clone() } else { name };
        Ok(())
    }

    pub(crate) fn set_active(&mut self, id: &str) -> Result<(), TerminalError> {
        if !self.contains(id) {
            return Err(TerminalError::Gone);
        }
        self.active = Some(id.to_owned());
        Ok(())
    }

    /// Removes one. If it was in front, the tab to its left (else the new first) takes over.
    pub(super) fn remove(&mut self, id: &str) -> Option<Session> {
        let at = self.order.iter().position(|o| o == id)?;
        self.order.remove(at);
        let gone = self.by_id.remove(id);
        if self.active.as_deref() == Some(id) {
            self.active = self.order.get(at.saturating_sub(1)).cloned();
        }
        gone
    }

    /// Removes every session but `keep`, which becomes the active one.
    pub(super) fn remove_others(&mut self, keep: &str) -> Result<Vec<Session>, TerminalError> {
        if !self.contains(keep) {
            return Err(TerminalError::Gone);
        }
        let others: Vec<String> = self.order.iter().filter(|o| *o != keep).cloned().collect();
        let gone = others.iter().filter_map(|o| self.by_id.remove(o)).collect();
        self.order = vec![keep.to_owned()];
        self.active = Some(keep.to_owned());
        Ok(gone)
    }

    pub(crate) fn list(&self) -> TerminalList {
        TerminalList {
            sessions: self.order.iter().filter_map(|id| self.by_id.get(id)).map(|s| s.info.clone()).collect(),
            active: self.active.clone(),
            window: self.window,
        }
    }

    /// Whether the terminal has a window of its own.
    pub(crate) fn set_window(&mut self, on: bool) {
        self.window = on;
    }

    /// Output arrived: into the ring. Returns the new total, or `None` when the session is gone.
    pub(crate) fn push(&mut self, id: &str, bytes: &[u8]) -> Option<u64> {
        self.by_id.get_mut(id).map(|s| s.ring.push(bytes))
    }

    /// The scrollback and the byte count it covers.
    pub(crate) fn attach(&self, id: &str) -> Result<(Vec<u8>, u64), TerminalError> {
        let s = self.by_id.get(id).ok_or(TerminalError::Gone)?;
        Ok((s.ring.snapshot(), s.ring.total()))
    }

    pub(super) fn mark_dead(&mut self, id: &str) {
        if let Some(s) = self.by_id.get_mut(id) {
            s.info.alive = false;
            s.io = None;
        }
    }

    fn drain_all(&mut self) -> Vec<Session> {
        self.order.clear();
        self.active = None;
        self.by_id.drain().map(|(_, s)| s).collect()
    }
}

/// The app's terminals.
#[derive(Default)]
pub struct Terminals {
    reg: Mutex<Registry>,
}

impl Terminals {
    pub(super) fn reg(&self) -> MutexGuard<'_, Registry> {
        self.reg.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(super) fn close_all(&self) {
        let all = self.reg().drain_all();
        kill_all(all);
    }
}

/// Tells every window the list changed.
pub(super) fn notify<R: Runtime>(app: &AppHandle<R>) {
    let Some(state) = app.try_state::<Terminals>() else { return };
    let list = state.reg().list();
    let _ = app.emit("terminal://sessions", &list);
}

pub(super) fn kill_all(sessions: Vec<Session>) {
    for mut s in sessions {
        if let Some(io) = s.io.as_mut() {
            io.kill();
        }
    }
}

/// Writes `data` into session `id`'s pty.
pub(super) fn write_to(state: &Terminals, id: &str, data: &str) -> Result<(), TerminalError> {
    if data.len() > MAX_WRITE_BYTES {
        return Err(TerminalError::Refused("input too large"));
    }
    let mut reg = state.reg();
    let io = reg.by_id.get_mut(id).and_then(|s| s.io.as_mut()).ok_or(TerminalError::Gone)?;
    io.writer.write_all(data.as_bytes()).and_then(|()| io.writer.flush()).map_err(|e| TerminalError::Pty(e.to_string()))
}
