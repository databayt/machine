//! The Linux backend. On X11: `GetImage` for pictures (non-granted apps masked), `XTest` for the real pointer
//! and keyboard, the window manager's window list for apps and windows. On any session: the accessibility bus
//! (AT-SPI) for one app in the background, `.desktop` files for installed apps, `arboard` for the clipboard.
//!
//! This file only routes: the work is in `linux_x11` (server, pictures, windows), `linux_xinput` (events),
//! `linux_atspi` (the accessibility bus), `linux_apps` (apps), `linux_clip` (clipboard), and the pure
//! `linux_session`, `linux_keys`, `linux_desktop`, `linux_mask`, `linux_pixels`, `linux_roles`.
//!
//! Wayland is honest, not emulated: the compositor forbids ordinary apps to capture other windows or send
//! input, so those calls answer `unsupported` with the reason and the way out (log in to an X11 session). The
//! accessibility bus still works there, so the apps, their windows, the element tree, actions, text and menus do.

use std::{
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant},
};

use image::RgbaImage;

use super::{
    backend::{AppInfo, BResult, Backend, BackendError, Button, Capture, DisplayInfo, Element, Permissions, Target, WindowInfo},
    linux_apps,
    linux_atspi::Atspi,
    linux_clip,
    linux_desktop::Entry,
    linux_mask::{Stacked, layers},
    linux_roles::is_virtual,
    linux_session::{NEEDS_A11Y, NO_DISPLAY, Session, WAYLAND_LIMIT, detect},
    linux_win,
    linux_x11::{X11, Xw},
    linux_xinput as input,
    scale::Pt,
    windows_geom::{PxRect, apply_masks},
};

const ENTRIES_TTL: Duration = Duration::from_mins(1);

/// The backend of a Linux desktop.
#[derive(Default)]
pub(super) struct LinuxBackend {
    x: Mutex<Option<Arc<X11>>>,
    at: Atspi,
    entries: Mutex<Option<(Instant, Arc<Vec<Entry>>)>>,
}

fn unsupported<T>(why: &str) -> BResult<T> {
    Err(BackendError::Unsupported(why.to_owned()))
}

fn session() -> Session {
    detect(|k| std::env::var(k).ok())
}

impl LinuxBackend {
    /// The X server, connected on first use. Wayland and a headless login say why there is none.
    fn x11(&self) -> BResult<Arc<X11>> {
        match session() {
            Session::Wayland => return unsupported(WAYLAND_LIMIT),
            Session::None => return unsupported(NO_DISPLAY),
            Session::X11 => {}
        }
        let mut g = self.x.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(x) = g.as_ref() {
            return Ok(Arc::clone(x));
        }
        let x = Arc::new(X11::connect()?);
        *g = Some(Arc::clone(&x));
        Ok(x)
    }

    fn entries(&self) -> Arc<Vec<Entry>> {
        let mut g = self.entries.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some((at, list)) = g.as_ref() && at.elapsed() < ENTRIES_TTL {
            return Arc::clone(list);
        }
        let list = Arc::new(linux_apps::entries());
        *g = Some((Instant::now(), Arc::clone(&list)));
        list
    }

    fn app_id(&self, pid: u32) -> String {
        linux_apps::info_of(pid, &self.entries()).id
    }

    /// The X windows of an app, top of the stack first.
    fn x_windows(&self, x: &X11, app: &str) -> Vec<Xw> {
        let mut v: Vec<Xw> = x.stacking().into_iter().filter(|w| w.pid != 0 && self.app_id(w.pid) == app).collect();
        v.reverse();
        v
    }

    fn running(&self) -> BResult<Vec<AppInfo>> {
        let entries = self.entries();
        let mut out: Vec<AppInfo> = Vec::new();
        if session() == Session::X11 {
            let x = self.x11()?;
            let mut stack = x.stacking();
            stack.reverse();
            for w in stack.into_iter().filter(|w| w.pid != 0) {
                let info = linux_apps::info_of(w.pid, &entries);
                if !out.iter().any(|a| a.id == info.id) {
                    out.push(info);
                }
            }
            return Ok(out);
        }
        linux_win::bus_apps(&self.at, &entries)
    }

    /// The accessibility window of a window id: a Wayland frame by its id, an X11 window by pid, title and place.
    fn ax_root(&self, window: u64) -> BResult<atspi::ObjectRefOwned> {
        if is_virtual(window) {
            return self.at.virtual_window(window).ok_or_else(|| BackendError::AxWindowUnresolvable(format!("window {window} is gone: list the windows again")));
        }
        linux_win::x_root(&self.at, &*self.x11()?, window)
    }

    fn element_for(&self, window: u64, target: Target) -> BResult<Option<atspi::ObjectRefOwned>> {
        Ok(match target {
            Target::Element(i) => Some(self.at.element(window, i)?),
            Target::Point(p) => self.at.at_point(&self.ax_root(window)?, p)?,
            Target::Focused => self.at.focused(&self.ax_root(window)?)?,
        })
    }

    fn first_window(&self, app: &str) -> BResult<u64> {
        self.list_windows(app)?.first().map(|w| w.id).ok_or_else(|| BackendError::NotFound(format!("{app} has no window")))
    }
}

impl Backend for LinuxBackend {
    fn permissions(&self) -> Permissions {
        let bus = self.at.status();
        let s = session();
        let mut notes = Vec::new();
        if let Err(e) = &bus {
            notes.push(e.to_string());
        }
        match s {
            Session::Wayland => notes.push(format!("{WAYLAND_LIMIT}.")),
            Session::None => notes.push(format!("{NO_DISPLAY}.")),
            Session::X11 => {}
        }
        if bus.is_ok() && s == Session::X11 {
            notes.push(format!("If a window shows nothing in the tree, {NEEDS_A11Y}."));
        }
        Permissions { accessibility: bus.is_ok(), screen_recording: s == Session::X11, notes }
    }
    fn displays(&self) -> BResult<Vec<DisplayInfo>> {
        Ok(self.x11()?.displays())
    }
    #[allow(clippy::cast_possible_truncation, reason = "monitor geometry is whole pixels well inside i32")]
    fn capture_display(&self, display: u32, exclude: &[String]) -> BResult<Capture> {
        let x = self.x11()?;
        let info = x.displays().into_iter().find(|d| d.id == display).ok_or_else(|| BackendError::NotFound(format!("no display {display}")))?;
        let rect = PxRect::new(info.origin.x.round() as i32, info.origin.y.round() as i32, info.size.0.round() as i32, info.size.1.round() as i32);
        let mut image = x.grab(x.root, rect)?;
        let stack: Vec<Stacked> = x.stacking().into_iter().map(|w| Stacked { app: self.app_id(w.pid), rect: w.rect, mapped: w.mapped && !w.minimized }).collect();
        apply_masks(&mut image, (rect.l, rect.t), &layers(&stack, exclude));
        Ok(Capture { image, display: info })
    }
    fn list_apps(&self) -> BResult<Vec<AppInfo>> {
        self.running()
    }
    fn resolve_app(&self, query: &str) -> BResult<AppInfo> {
        let q = query.trim();
        let running = self.running().unwrap_or_default();
        if let Some(a) = running.iter().find(|a| a.id == q).or_else(|| running.iter().find(|a| a.name.to_lowercase() == q.to_lowercase())) {
            return Ok(a.clone());
        }
        linux_apps::installed(q, &self.entries()).ok_or_else(|| BackendError::NotFound(format!("no app called \"{query}\" is running or installed")))
    }
    fn frontmost_app(&self) -> BResult<Option<AppInfo>> {
        if session() != Session::X11 {
            return Ok(None);
        }
        let x = self.x11()?;
        Ok(x.active().and_then(|w| x.window(w)).filter(|w| w.pid != 0).map(|w| linux_apps::info_of(w.pid, &self.entries())))
    }
    fn open_app(&self, app: &AppInfo) -> BResult<()> {
        linux_apps::open(app, &self.entries())
    }
    fn focus_app(&self, app: &AppInfo) -> BResult<()> {
        let x = self.x11()?;
        let w = self.x_windows(&x, &app.id).into_iter().next().ok_or_else(|| BackendError::NotFound(format!("{} has no window to bring forward", app.name)))?;
        x.raise(w.id)
    }
    fn list_windows(&self, app: &str) -> BResult<Vec<WindowInfo>> {
        if session() == Session::X11 {
            let x = self.x11()?;
            let mut first = true;
            return Ok(self
                .x_windows(&x, app)
                .into_iter()
                .filter(|w| !w.rect.is_empty() && (w.mapped || !w.title.is_empty()))
                .map(|w| {
                    let on_screen = w.mapped && !w.minimized;
                    WindowInfo { id: u64::from(w.id), app: app.to_owned(), title: w.title, frame: w.rect.frame(), on_screen, main: on_screen && std::mem::take(&mut first) }
                })
                .collect());
        }
        linux_win::bus_windows(&self.at, &self.entries(), app)
    }
    fn capture_window(&self, window: u64) -> BResult<(RgbaImage, WindowInfo)> {
        let x = self.x11()?;
        let w = x.window(u32::try_from(window).unwrap_or(0)).ok_or_else(|| BackendError::AxWindowUnresolvable(format!("window {window} is gone")))?;
        if !w.mapped || w.minimized {
            return Err(BackendError::AxWindowUnresolvable(format!("window {window} is minimized or on another desktop and cannot be captured")));
        }
        let image = x.grab(w.id, PxRect::new(0, 0, w.rect.width(), w.rect.height())).map_err(|e| BackendError::AxWindowUnresolvable(format!("window {window} cannot be captured: {e}")))?;
        let info = WindowInfo { id: window, app: self.app_id(w.pid), title: w.title, frame: w.rect.frame(), on_screen: true, main: false };
        Ok((image, info))
    }
    fn ax_tree(&self, window: u64) -> BResult<Vec<Element>> {
        self.at.tree(window, &self.ax_root(window)?)
    }
    fn focused_element(&self, app: &str) -> BResult<Option<Element>> {
        let root = self.ax_root(self.first_window(app)?)?;
        match self.at.focused(&root)? {
            Some(el) => Ok(Some(self.at.describe(&el, 0)?)),
            None => Ok(None),
        }
    }
    fn look(&self, app: &str, window: Option<u64>, target: Target) -> BResult<Option<Element>> {
        // The real pointer presses what is on top, which may not be this app's.
        let top = if let (None, Target::Point(p)) = (window, target) { Some(linux_win::top_at(&*self.x11()?, p).filter(|t| self.app_id(t.pid) == app)) } else { None };
        let Some(w) = top.map_or_else(|| window.map_or_else(|| self.first_window(app), Ok).map(Some), |t| Ok(t.map(|t| u64::from(t.id))))? else { return Ok(None) };
        self.element_for(w, target)?.map(|el| self.at.describe(&el, 0)).transpose()
    }
    fn pointer_position(&self) -> BResult<Pt> {
        input::pointer_position(&*self.x11()?)
    }
    fn pointer_move(&self, to: Pt) -> BResult<()> {
        input::pointer_move(&*self.x11()?, to)
    }
    fn pointer_button(&self, button: Button, down: bool) -> BResult<()> {
        input::pointer_button(&*self.x11()?, button, down)
    }
    fn click(&self, at: Pt, button: Button, count: u8, modifiers: &[String]) -> BResult<()> {
        input::click(&*self.x11()?, at, button, count, modifiers)
    }
    fn drag(&self, from: Pt, to: Pt) -> BResult<()> {
        input::drag(&*self.x11()?, from, to)
    }
    fn scroll(&self, at: Pt, dx: i32, dy: i32) -> BResult<()> {
        input::scroll(&*self.x11()?, at, dx, dy)
    }
    fn key_chord(&self, chord: &str, repeat: u32) -> BResult<()> {
        input::chord(&*self.x11()?, chord, repeat)
    }
    fn hold_key(&self, chord: &str, millis: u64) -> BResult<()> {
        input::hold(&*self.x11()?, chord, millis)
    }
    fn type_text(&self, text: &str) -> BResult<()> {
        input::type_text(&*self.x11()?, text)
    }
    fn app_click(&self, window: u64, target: Target, button: Button, count: u8) -> BResult<()> {
        let el = self.element_for(window, target)?.ok_or_else(|| BackendError::Failed("nothing there to click: no accessible element at that place".to_owned()))?;
        if button != Button::Left || count > 1 {
            return unsupported("Linux can only click an element once with its default action in the background; right and double clicks need the full-screen tier");
        }
        self.at.press(&el)
    }
    fn app_type(&self, window: u64, target: Target, text: &str) -> BResult<()> {
        let el = self.element_for(window, target)?.ok_or_else(|| BackendError::Failed("nothing there to type into: no accessible element at that place".to_owned()))?;
        self.at.insert(&el, text)
    }
    fn app_key(&self, app: &str, chord: &str) -> BResult<()> {
        let x = self.x11()?;
        let w = self.x_windows(&x, app).into_iter().next().ok_or_else(|| BackendError::NotFound(format!("{app} has no window to send the key to")))?;
        input::send_chord(&x, w.id, chord)
    }
    fn app_scroll(&self, window: u64, target: Target, dx: i32, dy: i32) -> BResult<()> {
        let x = self.x11()?;
        let w = x.window(u32::try_from(window).unwrap_or(0)).ok_or_else(|| BackendError::AxWindowUnresolvable(format!("window {window} is gone")))?;
        let at = match target {
            Target::Point(p) => p,
            Target::Element(i) => self.at.center(&self.at.element(window, i)?)?,
            Target::Focused => Pt { x: f64::from(w.rect.l) + f64::from(w.rect.width()) / 2.0, y: f64::from(w.rect.t) + f64::from(w.rect.height()) / 2.0 },
        };
        input::send_wheel(&x, w.id, at, Pt { x: f64::from(w.rect.l), y: f64::from(w.rect.t) }, dx, dy)
    }
    fn app_drag(&self, _window: u64, _from: Pt, _to: Pt) -> BResult<()> {
        unsupported("a drag inside one app cannot be done in the background on Linux; use the full-screen tier (request_full_control)")
    }
    fn press_menu(&self, app: &str, path: &[String]) -> BResult<()> {
        self.at.menu(&self.ax_root(self.first_window(app)?)?, path)
    }
    fn clipboard_read(&self) -> BResult<String> {
        linux_clip::read()
    }
    fn clipboard_write(&self, text: &str) -> BResult<()> {
        linux_clip::write(text)
    }
    fn secure_input_active(&self) -> bool {
        false
    }
}
