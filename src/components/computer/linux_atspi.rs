//! Linux: the accessibility bus (AT-SPI over D-Bus). It is the background tier on Linux and the only part that
//! still works on Wayland: the apps, their windows, the element tree of a window, the actions an element
//! offers, text insertion, and the menu bar. Every call is a request to the app; a stuck app costs its own
//! answer, not the others.
//!
//! The bus must be on (`toolkit-accessibility`); when it is not, the first call says how to turn it on.
//! The calls are async (zbus); the backend is synchronous, so each public method blocks on the runtime Kun
//! already has, from the pool thread the executor calls it on.

use std::{
    collections::HashMap,
    sync::{Mutex, PoisonError},
};

use atspi::{
    AccessibilityConnection, CoordType, Interface, ObjectRefOwned, Role, State,
    proxy::{
        accessible::{AccessibleProxy, ObjectRefExt},
        proxy_ext::ProxyExt,
    },
    zbus::{fdo::DBusProxy, names::BusName},
};
use tauri::async_runtime::block_on;

use super::{
    backend::{BResult, BackendError, Element},
    linux_atspi_act::{at_point_async, focused_async, insert_async, menu_async, press_async},
    linux_roles::{clip, role_word, virtual_id},
    linux_session::NEEDS_A11Y,
    scale::Pt,
};

pub(super) const MAX_NODES: usize = 500;
pub(super) const MAX_DEPTH: usize = 16;
const CACHE_WINDOWS: usize = 16;

pub(super) type Conn = AccessibilityConnection;

/// An application on the bus.
#[derive(Debug, Clone)]
pub(super) struct AtApp {
    pub(super) obj: ObjectRefOwned,
    pub(super) name: String,
    pub(super) pid: u32,
}

/// A top-level window on the bus.
#[derive(Debug, Clone)]
pub(super) struct AtWin {
    pub(super) obj: ObjectRefOwned,
    pub(super) title: String,
    pub(super) frame: [f64; 4],
}

/// The accessibility side of the Linux backend.
#[derive(Default)]
pub(super) struct Atspi {
    conn: Mutex<Option<Conn>>,
    /// The latest tree of each window, so an element index means what it meant when listed.
    cache: Mutex<HashMap<u64, Vec<ObjectRefOwned>>>,
    /// Wayland has no window ids of its own: each frame gets one here.
    virt: Mutex<(u64, HashMap<u64, ObjectRefOwned>)>,
}

fn fail(what: &str, e: impl std::fmt::Display) -> BackendError {
    BackendError::Failed(format!("{what}: {e}"))
}

pub(super) async fn acc<'a>(c: &'a Conn, r: &ObjectRefOwned) -> Option<AccessibleProxy<'a>> {
    if r.is_null() { None } else { r.clone().into_accessible_proxy(c.connection()).await.ok() }
}

pub(super) async fn kids(c: &Conn, r: &ObjectRefOwned) -> Vec<ObjectRefOwned> {
    match acc(c, r).await {
        Some(p) => p.get_children().await.unwrap_or_default(),
        None => Vec::new(),
    }
}

pub(super) async fn extents(c: &Conn, r: &ObjectRefOwned) -> [f64; 4] {
    let Some(p) = acc(c, r).await else { return [0.0; 4] };
    let Ok(all) = p.proxies().await else { return [0.0; 4] };
    let Ok(comp) = all.component().await else { return [0.0; 4] };
    comp.get_extents(CoordType::Screen).await.map_or([0.0; 4], |(x, y, w, h)| [f64::from(x), f64::from(y), f64::from(w.max(0)), f64::from(h.max(0))])
}

async fn describe_async(c: &Conn, r: &ObjectRefOwned, index: u32) -> Element {
    let blank = Element { index, role: "element".to_owned(), subrole: None, title: String::new(), frame: [0.0; 4], is_password: false, actions: Vec::new() };
    let Some(p) = acc(c, r).await else { return blank };
    let name = p.name().await.unwrap_or_default();
    let password = p.get_role().await.is_ok_and(|role| role == Role::PasswordText);
    let role = p.get_role_name().await.map(|n| role_word(&n)).unwrap_or(blank.role.clone());
    let all = p.proxies().await.ok();
    let (mut actions, mut value) = (Vec::new(), String::new());
    if let Some(all) = &all {
        if let Ok(a) = all.action().await {
            actions = a.get_actions().await.unwrap_or_default().into_iter().map(|a| a.name).collect();
        }
        if name.is_empty() && !password && let Ok(t) = all.text().await {
            let n = t.character_count().await.unwrap_or(0).min(120);
            value = t.get_text(0, n).await.unwrap_or_default();
        }
    }
    let title = if name.is_empty() { value } else { name };
    Element { index, role, subrole: password.then(|| "password text".to_owned()), title: clip(&title), frame: extents(c, r).await, is_password: password, actions }
}

async fn walk_async(c: &Conn, root: &ObjectRefOwned) -> (Vec<Element>, Vec<ObjectRefOwned>) {
    let (mut elements, mut handles) = (Vec::new(), Vec::new());
    let mut stack = vec![(root.clone(), 0_usize)];
    while let Some((r, depth)) = stack.pop() {
        if elements.len() >= MAX_NODES {
            break;
        }
        elements.push(describe_async(c, &r, u32::try_from(elements.len()).unwrap_or(u32::MAX)).await);
        if depth < MAX_DEPTH {
            stack.extend(kids(c, &r).await.into_iter().rev().filter(|k| !k.is_null()).map(|k| (k, depth + 1)));
        }
        handles.push(r);
    }
    (elements, handles)
}

async fn apps_async(c: &Conn) -> BResult<Vec<AtApp>> {
    let root = c.root_accessible_on_registry().await.map_err(|e| BackendError::PermissionDenied(format!("the accessibility bus did not answer ({e}): {NEEDS_A11Y}")))?;
    let list = root.get_children().await.map_err(|e| fail("the accessibility bus did not answer", e))?;
    let dbus = DBusProxy::new(c.connection()).await.map_err(|e| fail("the session bus did not answer", e))?;
    let mut out = Vec::new();
    for obj in list.into_iter().filter(|k| !k.is_null()) {
        let name = match acc(c, &obj).await {
            Some(p) => p.name().await.unwrap_or_default(),
            None => continue,
        };
        let pid = match obj.name() {
            Some(unique) => dbus.get_connection_unix_process_id(BusName::from(unique.clone())).await.unwrap_or(0),
            None => 0,
        };
        out.push(AtApp { obj, name, pid });
    }
    Ok(out)
}

async fn windows_async(c: &Conn, app: &ObjectRefOwned) -> Vec<AtWin> {
    let mut out = Vec::new();
    for obj in kids(c, app).await.into_iter().filter(|k| !k.is_null()) {
        let Some(p) = acc(c, &obj).await else { continue };
        if !p.get_role().await.is_ok_and(|r| matches!(r, Role::Frame | Role::Dialog | Role::Window | Role::Alert | Role::FileChooser)) {
            continue;
        }
        let showing = p.get_state().await.is_ok_and(|s| s.contains(State::Showing) || s.contains(State::Visible));
        let title = p.name().await.unwrap_or_default();
        if showing || !title.is_empty() {
            out.push(AtWin { frame: extents(c, &obj).await, title, obj });
        }
    }
    out
}

impl Atspi {
    fn connection(&self) -> BResult<Conn> {
        let mut g = self.conn.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(c) = g.as_ref() {
            return Ok(c.clone());
        }
        let c = block_on(AccessibilityConnection::new()).map_err(|e| BackendError::PermissionDenied(format!("the accessibility bus is not reachable ({e}): {NEEDS_A11Y}")))?;
        *g = Some(c.clone());
        Ok(c)
    }

    /// Whether the bus can be reached; the reason when it cannot.
    ///
    /// # Errors
    /// The `PermissionDenied` message that says how to turn accessibility on.
    pub(super) fn status(&self) -> BResult<()> {
        self.connection().map(|_| ())
    }

    /// The applications on the bus.
    ///
    /// # Errors
    /// `PermissionDenied` when the bus is off, `Failed` when it does not answer.
    pub(super) fn apps(&self) -> BResult<Vec<AtApp>> {
        let c = self.connection()?;
        block_on(apps_async(&c))
    }

    /// The top-level windows of an application.
    ///
    /// # Errors
    /// `PermissionDenied` when the bus is off.
    pub(super) fn windows_of(&self, app: &ObjectRefOwned) -> BResult<Vec<AtWin>> {
        let c = self.connection()?;
        Ok(block_on(windows_async(&c, app)))
    }

    /// Gives a window of a Wayland session an id of its own, and remembers what it is.
    pub(super) fn register(&self, obj: &ObjectRefOwned) -> u64 {
        let mut g = self.virt.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some((id, _)) = g.1.iter().find(|(_, o)| *o == obj) {
            return *id;
        }
        g.0 += 1;
        let id = virtual_id(g.0);
        g.1.insert(id, obj.clone());
        id
    }

    /// The window a Wayland id names.
    #[must_use]
    pub(super) fn virtual_window(&self, id: u64) -> Option<ObjectRefOwned> {
        self.virt.lock().unwrap_or_else(PoisonError::into_inner).1.get(&id).cloned()
    }

    /// Reads a window's tree and remembers its elements under `window`.
    ///
    /// # Errors
    /// `PermissionDenied` when the bus is off.
    pub(super) fn tree(&self, window: u64, root: &ObjectRefOwned) -> BResult<Vec<Element>> {
        let c = self.connection()?;
        let (elements, handles) = block_on(walk_async(&c, root));
        let mut m = self.cache.lock().unwrap_or_else(PoisonError::into_inner);
        if m.len() >= CACHE_WINDOWS && !m.contains_key(&window) {
            m.clear();
        }
        m.insert(window, handles);
        Ok(elements)
    }

    /// The element of the latest tree of `window`.
    ///
    /// # Errors
    /// `NotFound` when the window has no tree yet, or no such index.
    pub(super) fn element(&self, window: u64, index: u32) -> BResult<ObjectRefOwned> {
        let m = self.cache.lock().unwrap_or_else(PoisonError::into_inner);
        m.get(&window).and_then(|v| v.get(usize::try_from(index).ok()?)).cloned().ok_or_else(|| BackendError::NotFound(format!("element {index} is not in the latest list of window {window}: take a new app_screenshot")))
    }

    /// One element as the agent sees it.
    pub(super) fn describe(&self, r: &ObjectRefOwned, index: u32) -> BResult<Element> {
        let c = self.connection()?;
        Ok(block_on(describe_async(&c, r, index)))
    }

    /// The middle of an element, in screen pixels.
    pub(super) fn center(&self, r: &ObjectRefOwned) -> BResult<Pt> {
        let c = self.connection()?;
        let f = block_on(extents(&c, r));
        Ok(Pt { x: f[0] + f[2] / 2.0, y: f[1] + f[3] / 2.0 })
    }

    /// Runs the element's click action (`click`, `press`, `activate`, ...).
    ///
    /// # Errors
    /// `Failed` when it offers none or the app declines.
    pub(super) fn press(&self, r: &ObjectRefOwned) -> BResult<()> {
        let c = self.connection()?;
        block_on(press_async(&c, r))
    }

    /// Inserts text at the caret of an editable element.
    ///
    /// # Errors
    /// `Failed` when the element takes no text.
    pub(super) fn insert(&self, r: &ObjectRefOwned, text: &str) -> BResult<()> {
        let c = self.connection()?;
        block_on(insert_async(&c, r, text))
    }

    /// The element with the keyboard focus in a window.
    pub(super) fn focused(&self, window: &ObjectRefOwned) -> BResult<Option<ObjectRefOwned>> {
        let c = self.connection()?;
        Ok(block_on(focused_async(&c, window)))
    }

    /// The element at a screen point inside a window.
    pub(super) fn at_point(&self, window: &ObjectRefOwned, at: Pt) -> BResult<Option<ObjectRefOwned>> {
        let c = self.connection()?;
        Ok(block_on(at_point_async(&c, window, at)))
    }

    /// A menu item by path, pressing only through the bus (no pointer, no focus).
    ///
    /// # Errors
    /// `NotFound` for a title that is not there, `Failed` when an item will not act.
    pub(super) fn menu(&self, window: &ObjectRefOwned, path: &[String]) -> BResult<()> {
        let c = self.connection()?;
        block_on(menu_async(&c, window, path))
    }

    /// Whether an element offers an interface (used to tell a text field from a label).
    pub(super) fn has(&self, r: &ObjectRefOwned, iface: Interface) -> bool {
        let Ok(c) = self.connection() else { return false };
        block_on(async {
            match acc(&c, r).await {
                Some(p) => p.get_interfaces().await.is_ok_and(|s| s.contains(iface)),
                None => false,
            }
        })
    }
}
