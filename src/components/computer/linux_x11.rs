//! Linux, X11: the connection to the X server, the monitors, the window list and pictures. Pictures are
//! `GetImage` of the root window or of one window; the monitors come from RandR; the windows from the window
//! manager's `_NET_CLIENT_LIST_STACKING`, bottom of the stack first. Points are physical pixels of the screen
//! (scale 1): X has no logical points of its own.
//!
//! Pictures of a window are what the server holds for it: with a compositing window manager that is the whole
//! window even when covered; without one, a covered part is whatever the server remembers. Non-granted apps are
//! masked after the copy (`linux_mask`, `windows_geom::apply_masks`), not excluded by the compositor.

use image::RgbaImage;
use x11rb::{
    connection::Connection,
    protocol::{
        randr::ConnectionExt as _,
        xproto::{Atom, AtomEnum, ClientMessageEvent, ConnectionExt as _, EventMask, ImageFormat, ImageOrder, MapState, Window},
    },
    rust_connection::RustConnection,
};

use super::{
    backend::{BResult, BackendError, DisplayInfo},
    linux_pixels::{Format, to_rgba},
    scale::Pt,
    windows_geom::PxRect,
};

/// The atoms the backend reads or sends.
pub(super) struct Atoms {
    client_list_stacking: Atom,
    wm_pid: Atom,
    net_wm_name: Atom,
    utf8: Atom,
    wm_state: Atom,
    hidden: Atom,
    active_window: Atom,
}

/// A window of the stacking list.
#[derive(Debug, Clone)]
pub(super) struct Xw {
    pub(super) id: u32,
    pub(super) pid: u32,
    pub(super) title: String,
    pub(super) rect: PxRect,
    pub(super) mapped: bool,
    pub(super) minimized: bool,
}

/// A live connection to the X server.
pub(super) struct X11 {
    pub(super) conn: RustConnection,
    pub(super) root: Window,
    atoms: Atoms,
    format: Format,
    size: (u16, u16),
}

fn failed(what: &str, e: impl std::fmt::Display) -> BackendError {
    BackendError::Failed(format!("{what}: {e}"))
}

impl X11 {
    /// Connects to `$DISPLAY`.
    ///
    /// # Errors
    /// `Failed` when the server cannot be reached, or does not speak a pixel format Kun reads.
    pub(super) fn connect() -> BResult<Self> {
        let (conn, num) = RustConnection::connect(None).map_err(|e| failed("could not connect to the X server", e))?;
        let setup = conn.setup();
        let screen = setup.roots.get(num).ok_or_else(|| BackendError::Failed("the X server has no screen".to_owned()))?;
        let bits = setup.pixmap_formats.iter().find(|f| f.depth == screen.root_depth).map_or(32, |f| f.bits_per_pixel);
        let visual = screen.allowed_depths.iter().flat_map(|d| d.visuals.iter()).find(|v| v.visual_id == screen.root_visual).ok_or_else(|| BackendError::Failed("the X server has no root visual".to_owned()))?;
        let format = Format { bits, red: visual.red_mask, green: visual.green_mask, blue: visual.blue_mask, msb_first: setup.image_byte_order == ImageOrder::MSB_FIRST };
        let (root, size) = (screen.root, (screen.width_in_pixels, screen.height_in_pixels));
        let intern = |name: &str| conn.intern_atom(false, name.as_bytes()).map_err(|e| failed("the X server did not answer", e));
        let cookies = [intern("_NET_CLIENT_LIST_STACKING")?, intern("_NET_WM_PID")?, intern("_NET_WM_NAME")?, intern("UTF8_STRING")?, intern("_NET_WM_STATE")?, intern("_NET_WM_STATE_HIDDEN")?, intern("_NET_ACTIVE_WINDOW")?];
        let mut ids = Vec::new();
        for c in cookies {
            ids.push(c.reply().map_err(|e| failed("the X server did not answer", e))?.atom);
        }
        let atoms = Atoms { client_list_stacking: ids[0], wm_pid: ids[1], net_wm_name: ids[2], utf8: ids[3], wm_state: ids[4], hidden: ids[5], active_window: ids[6] };
        Ok(Self { conn, root, atoms, format, size })
    }

    /// The monitors that are on, from RandR, else the one screen.
    ///
    /// # Errors
    /// `Failed` when the server lists none.
    pub(super) fn displays(&self) -> BResult<Vec<DisplayInfo>> {
        let monitors = self.conn.randr_get_monitors(self.root, true).ok().and_then(|c| c.reply().ok()).map(|r| r.monitors).unwrap_or_default();
        let mut out: Vec<DisplayInfo> = monitors
            .iter()
            .enumerate()
            .map(|(i, m)| {
                let name = self.conn.get_atom_name(m.name).ok().and_then(|c| c.reply().ok()).map_or_else(|| format!("Display {}", i + 1), |r| String::from_utf8_lossy(&r.name).into_owned());
                DisplayInfo { id: u32::try_from(i + 1).unwrap_or(1), name, origin: Pt { x: f64::from(m.x), y: f64::from(m.y) }, size: (f64::from(m.width), f64::from(m.height)), scale: 1.0, primary: m.primary }
            })
            .collect();
        if out.is_empty() {
            out.push(DisplayInfo { id: 1, name: "Screen".to_owned(), origin: Pt { x: 0.0, y: 0.0 }, size: (f64::from(self.size.0), f64::from(self.size.1)), scale: 1.0, primary: true });
        }
        Ok(out)
    }

    /// A copy of a rectangle of a drawable (the root, or one window).
    ///
    /// # Errors
    /// `Failed` when the server refuses (a window that is not on screen) or answers in a format Kun cannot read.
    pub(super) fn grab(&self, drawable: u32, rect: PxRect) -> BResult<RgbaImage> {
        let (w, h) = (u16::try_from(rect.width()).unwrap_or(0), u16::try_from(rect.height()).unwrap_or(0));
        if w == 0 || h == 0 {
            return Err(BackendError::Failed("that part of the screen has no size".to_owned()));
        }
        let (x, y) = (i16::try_from(rect.l).unwrap_or(0), i16::try_from(rect.t).unwrap_or(0));
        let reply = self.conn.get_image(ImageFormat::Z_PIXMAP, drawable, x, y, w, h, u32::MAX).map_err(|e| failed("the screen could not be copied", e))?.reply().map_err(|e| failed("the screen could not be copied", e))?;
        to_rgba(&reply.data, u32::from(w), u32::from(h), &self.format).ok_or_else(|| BackendError::Failed("the screen came back in a pixel format Kun does not read".to_owned()))
    }

    fn property32(&self, window: Window, property: Atom, kind: impl Into<Atom>, max: u32) -> Vec<u32> {
        self.conn.get_property(false, window, property, kind, 0, max).ok().and_then(|c| c.reply().ok()).and_then(|r| r.value32().map(Iterator::collect)).unwrap_or_default()
    }

    fn title(&self, window: Window) -> String {
        let read = |property: Atom, kind: Atom| self.conn.get_property(false, window, property, kind, 0, 512).ok().and_then(|c| c.reply().ok()).map(|r| String::from_utf8_lossy(&r.value).into_owned()).filter(|s| !s.is_empty());
        read(self.atoms.net_wm_name, self.atoms.utf8).or_else(|| read(AtomEnum::WM_NAME.into(), AtomEnum::STRING.into())).unwrap_or_default()
    }

    /// One window as the window manager lists it.
    #[must_use]
    pub(super) fn window(&self, id: u32) -> Option<Xw> {
        let geo = self.conn.get_geometry(id).ok()?.reply().ok()?;
        let at = self.conn.translate_coordinates(id, self.root, 0, 0).ok()?.reply().ok()?;
        let mapped = self.conn.get_window_attributes(id).ok()?.reply().ok()?.map_state == MapState::VIEWABLE;
        let minimized = self.property32(id, self.atoms.wm_state, AtomEnum::ATOM, 32).contains(&self.atoms.hidden);
        let pid = self.property32(id, self.atoms.wm_pid, AtomEnum::CARDINAL, 1).first().copied().unwrap_or(0);
        Some(Xw { id, pid, title: self.title(id), rect: PxRect::new(i32::from(at.dst_x), i32::from(at.dst_y), i32::from(geo.width), i32::from(geo.height)), mapped, minimized })
    }

    /// Every managed window, **bottom of the stacking order first** (EWMH order).
    #[must_use]
    pub(super) fn stacking(&self) -> Vec<Xw> {
        self.property32(self.root, self.atoms.client_list_stacking, AtomEnum::WINDOW, 4096).into_iter().filter_map(|w| self.window(w)).collect()
    }

    /// The window the window manager says is active.
    #[must_use]
    pub(super) fn active(&self) -> Option<u32> {
        self.property32(self.root, self.atoms.active_window, AtomEnum::WINDOW, 1).first().copied().filter(|w| *w != 0)
    }

    /// Asks the window manager to raise and focus a window (the EWMH way; a source of 2 says "a pager").
    ///
    /// # Errors
    /// `Failed` when the request cannot be sent.
    pub(super) fn raise(&self, window: u32) -> BResult<()> {
        let event = ClientMessageEvent::new(32, window, self.atoms.active_window, [2, 0, 0, 0, 0]);
        self.conn.send_event(false, self.root, EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY, event).map_err(|e| failed("the window manager did not answer", e))?;
        self.conn.flush().map_err(|e| failed("the window manager did not answer", e))
    }
}
