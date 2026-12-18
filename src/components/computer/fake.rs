//! A desktop for tests: three apps, a 1440 x 900 point display at 2x, a window with a few elements, a log of calls.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use image::{Rgba, RgbaImage};

use super::{
    backend::{AppInfo, BResult, Backend, BackendError, Button, Capture, DisplayInfo, Element, Permissions, Target, WindowInfo},
    scale::Pt,
};

pub(super) const KUN: &str = "org.databayt.kun";
pub(super) const EDIT: &str = "com.apple.TextEdit";
pub(super) const SAFARI: &str = "com.apple.Safari";
pub(super) const EDIT_WINDOW: u64 = 11;
pub(super) const SAFARI_WINDOW: u64 = 21;

struct State {
    apps: Vec<AppInfo>,
    front: String,
    windows: Vec<WindowInfo>,
    display: DisplayInfo,
    perms: Permissions,
    secure: bool,
    pointer: Pt,
    clipboard: String,
    calls: Vec<String>,
    exclude: Vec<String>,
    inputs: usize,
    switch_after: Option<(usize, String)>,
    focused: Option<Element>,
    tree: Vec<Element>,
    looks: usize,
    relabel: Option<(usize, Vec<Element>)>,
    typing: Option<OnLetter>,
}

type OnLetter = Arc<dyn Fn(usize) + Send + Sync>;

pub(super) struct Fake(Mutex<State>);

fn app(id: &str, name: &str, pid: u32, is_self: bool) -> AppInfo {
    AppInfo { id: id.to_owned(), name: name.to_owned(), pid, is_self }
}

pub(super) fn el(index: u32, role: &str, title: &str, frame: [f64; 4], is_password: bool) -> Element {
    Element { index, role: role.to_owned(), subrole: is_password.then(|| "AXSecureTextField".to_owned()), title: title.to_owned(), frame, is_password, actions: vec!["AXPress".to_owned()] }
}

fn tree() -> Vec<Element> {
    vec![
        el(0, "AXWindow", "Untitled", [100.0, 100.0, 600.0, 400.0], false),
        el(1, "AXTextArea", "Body", [100.0, 140.0, 600.0, 360.0], false),
        el(2, "AXButton", "Save", [120.0, 110.0, 60.0, 20.0], false),
        el(3, "AXTextField", "Password", [120.0, 200.0, 200.0, 20.0], true),
    ]
}

impl Default for Fake {
    fn default() -> Self {
        let window = |id, app: &str, title: &str, frame| WindowInfo { id, app: app.to_owned(), title: title.to_owned(), frame, on_screen: true, main: true };
        Self(Mutex::new(State {
            apps: vec![app(KUN, "Kun", 1, true), app(EDIT, "TextEdit", 2, false), app(SAFARI, "Safari", 3, false)],
            front: EDIT.to_owned(),
            windows: vec![window(EDIT_WINDOW, EDIT, "Untitled", [100.0, 100.0, 600.0, 400.0]), window(SAFARI_WINDOW, SAFARI, "Start", [50.0, 50.0, 800.0, 500.0])],
            display: DisplayInfo { id: 1, name: "Built-in".to_owned(), origin: Pt { x: 0.0, y: 0.0 }, size: (1440.0, 900.0), scale: 2.0, primary: true },
            perms: Permissions { accessibility: true, screen_recording: true, notes: Vec::new() },
            secure: false,
            pointer: Pt { x: 10.0, y: 10.0 },
            clipboard: String::new(),
            calls: Vec::new(),
            exclude: Vec::new(),
            inputs: 0,
            switch_after: None,
            tree: tree(),
            looks: 0,
            relabel: None,
            typing: None,
            focused: Some(el(1, "AXTextArea", "Body", [100.0, 140.0, 600.0, 360.0], false)),
        }))
    }
}

impl Fake {
    fn st(&self) -> MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Every call so far, as `name args` lines.
    pub(super) fn calls(&self) -> Vec<String> {
        self.st().calls.clone()
    }

    /// The apps the last `capture_display` was told to leave out.
    pub(super) fn excluded(&self) -> Vec<String> {
        self.st().exclude.clone()
    }

    pub(super) fn set_front(&self, id: &str) {
        self.st().front = id.to_owned();
    }

    pub(super) fn set_secure(&self, on: bool) {
        self.st().secure = on;
    }

    pub(super) fn set_permissions(&self, accessibility: bool, screen_recording: bool) {
        self.st().perms = Permissions { accessibility, screen_recording, notes: vec!["turn it on in Settings".to_owned()] };
    }

    /// After the `n`th input action the app in front becomes `id`.
    pub(super) fn switch_front_after(&self, n: usize, id: &str) {
        self.st().switch_after = Some((n, id.to_owned()));
    }

    pub(super) fn set_focused(&self, e: Option<Element>) {
        self.st().focused = e;
    }

    /// Records an input action, and applies the scripted front switch.
    #[allow(clippy::unnecessary_wraps)] // every backend method returns BResult; the helper stays uniform
    fn input(&self, line: String) -> BResult<()> {
        let mut s = self.st();
        s.calls.push(line);
        s.inputs += 1;
        if let Some((n, id)) = s.switch_after.clone()
            && s.inputs == n
        {
            s.front = id;
        }
        Ok(())
    }

    /// A password field, as the tree has one at index 3.
    pub(super) fn ax_password() -> Element {
        el(3, "AXTextField", "Password", [120.0, 200.0, 200.0, 20.0], true)
    }

    pub(super) fn set_tree(&self, tree: Vec<Element>) {
        self.st().tree = tree;
    }

    pub(super) fn set_frame(&self, window: u64, frame: [f64; 4]) {
        self.st().windows.iter_mut().filter(|w| w.id == window).for_each(|w| w.frame = frame);
    }

    /// After `n` looks the windows show something else.
    pub(super) fn change_after_looks(&self, n: usize, tree: Vec<Element>) {
        self.st().relabel = Some((n, tree));
    }

    /// `type_text` calls this before each letter, as the OS code reads the stop flag.
    pub(super) fn on_letter(&self, f: impl Fn(usize) + Send + Sync + 'static) {
        self.st().typing = Some(Arc::new(f));
    }
}

fn paint(w: u32, h: u32) -> RgbaImage {
    RgbaImage::from_fn(w, h, |x, y| Rgba([u8::try_from(x % 256).unwrap_or(0), u8::try_from(y % 256).unwrap_or(0), 128, 255]))
}

impl Backend for Fake {
    fn permissions(&self) -> Permissions {
        self.st().perms.clone()
    }
    fn displays(&self) -> BResult<Vec<DisplayInfo>> {
        Ok(vec![self.st().display.clone()])
    }
    fn capture_display(&self, display: u32, exclude: &[String]) -> BResult<Capture> {
        let mut s = self.st();
        if display != s.display.id {
            return Err(BackendError::NotFound(format!("no display {display}")));
        }
        s.exclude = exclude.to_vec();
        s.calls.push(format!("capture_display {display}"));
        let d = s.display.clone();
        let (w, h) = (super::scale::px(d.size.0 * d.scale), super::scale::px(d.size.1 * d.scale));
        Ok(Capture { image: paint(w, h), display: d })
    }
    fn list_apps(&self) -> BResult<Vec<AppInfo>> {
        Ok(self.st().apps.clone())
    }
    fn resolve_app(&self, query: &str) -> BResult<AppInfo> {
        let q = query.to_lowercase();
        self.st().apps.iter().find(|a| a.id == query || a.name.to_lowercase() == q).cloned().ok_or_else(|| BackendError::NotFound(format!("no app called {query}")))
    }
    fn frontmost_app(&self) -> BResult<Option<AppInfo>> {
        let s = self.st();
        Ok(s.apps.iter().find(|a| a.id == s.front).cloned())
    }
    fn open_app(&self, app: &AppInfo) -> BResult<()> {
        self.st().calls.push(format!("open_app {}", app.id));
        Ok(())
    }
    fn focus_app(&self, app: &AppInfo) -> BResult<()> {
        self.st().calls.push(format!("focus_app {}", app.id));
        self.st().front = app.id.clone();
        Ok(())
    }
    fn list_windows(&self, app: &str) -> BResult<Vec<WindowInfo>> {
        Ok(self.st().windows.iter().filter(|w| w.app == app).cloned().collect())
    }
    fn capture_window(&self, window: u64) -> BResult<(RgbaImage, WindowInfo)> {
        let w = self.st().windows.iter().find(|w| w.id == window).cloned().ok_or_else(|| BackendError::AxWindowUnresolvable(format!("no window {window}")))?;
        Ok((paint(super::scale::px(w.frame[2] * 2.0), super::scale::px(w.frame[3] * 2.0)), w))
    }
    fn ax_tree(&self, window: u64) -> BResult<Vec<Element>> {
        let t = self.st().tree.clone();
        if window != EDIT_WINDOW && window != SAFARI_WINDOW { Err(BackendError::AxWindowUnresolvable(format!("no window {window}"))) } else { Ok(t) }
    }
    fn focused_element(&self, _app: &str) -> BResult<Option<Element>> {
        Ok(self.st().focused.clone())
    }
    fn look(&self, app: &str, window: Option<u64>, target: Target) -> BResult<Option<Element>> {
        let mut s = self.st();
        s.looks += 1;
        if let Some((n, list)) = s.relabel.clone()
            && s.looks > n
        {
            s.tree = list;
        }
        let front = s.windows.iter().find(|w| w.app == app).map(|w| w.id);
        let tree = s.tree.clone();
        let hit = |p: Pt| tree.iter().rev().find(|e| p.x >= e.frame[0] && p.y >= e.frame[1] && p.x <= e.frame[0] + e.frame[2] && p.y <= e.frame[1] + e.frame[3]).cloned();
        Ok(match target {
            Target::Element(i) => window.or(front).and_then(|_| tree.iter().find(|e| e.index == i).cloned()),
            Target::Point(p) => hit(p),
            Target::Focused => s.focused.clone(),
        })
    }
    fn pointer_position(&self) -> BResult<Pt> {
        Ok(self.st().pointer)
    }
    fn pointer_move(&self, to: Pt) -> BResult<()> {
        self.st().pointer = to;
        self.input(format!("pointer_move {} {}", to.x, to.y))
    }
    fn pointer_button(&self, button: Button, down: bool) -> BResult<()> {
        self.input(format!("pointer_button {button:?} {down}"))
    }
    fn click(&self, at: Pt, button: Button, count: u8, modifiers: &[String]) -> BResult<()> {
        self.st().pointer = at;
        self.input(format!("click {} {} {button:?} x{count} [{}]", at.x, at.y, modifiers.join("+")))
    }
    fn drag(&self, from: Pt, to: Pt) -> BResult<()> {
        self.input(format!("drag {} {} -> {} {}", from.x, from.y, to.x, to.y))
    }
    fn scroll(&self, at: Pt, dx: i32, dy: i32) -> BResult<()> {
        self.input(format!("scroll {} {} {dx} {dy}", at.x, at.y))
    }
    fn key_chord(&self, chord: &str, repeat: u32) -> BResult<()> {
        self.input(format!("key {chord} x{repeat}"))
    }
    fn hold_key(&self, chord: &str, millis: u64) -> BResult<()> {
        self.input(format!("hold_key {chord} {millis}ms"))
    }
    fn type_text(&self, text: &str) -> BResult<()> {
        let hook = self.st().typing.clone();
        let mut typed = String::new();
        for (i, c) in text.chars().enumerate() {
            if let Some(f) = &hook {
                f(i);
            }
            if super::halt::stopped() {
                self.input(format!("type {typed}"))?;
                return Err(BackendError::Stopped);
            }
            typed.push(c);
        }
        self.input(format!("type {text}"))
    }
    fn app_click(&self, window: u64, target: Target, button: Button, count: u8) -> BResult<()> {
        self.input(format!("app_click {window} {target:?} {button:?} x{count}"))
    }
    fn app_type(&self, window: u64, target: Target, text: &str) -> BResult<()> {
        self.input(format!("app_type {window} {target:?} {text}"))
    }
    fn app_key(&self, app: &str, chord: &str) -> BResult<()> {
        self.input(format!("app_key {app} {chord}"))
    }
    fn app_scroll(&self, window: u64, target: Target, dx: i32, dy: i32) -> BResult<()> {
        self.input(format!("app_scroll {window} {target:?} {dx} {dy}"))
    }
    fn app_drag(&self, window: u64, from: Pt, to: Pt) -> BResult<()> {
        self.input(format!("app_drag {window} {} {} -> {} {}", from.x, from.y, to.x, to.y))
    }
    fn press_menu(&self, app: &str, path: &[String]) -> BResult<()> {
        self.input(format!("press_menu {app} {}", path.join(">")))
    }
    fn clipboard_read(&self) -> BResult<String> {
        Ok(self.st().clipboard.clone())
    }
    fn clipboard_write(&self, text: &str) -> BResult<()> {
        self.st().clipboard = text.to_owned();
        Ok(())
    }
    fn secure_input_active(&self) -> bool {
        self.st().secure
    }
}
