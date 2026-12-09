//! Windows: running apps and their windows (`EnumWindows` in stacking order), installed apps (Start menu
//! shortcuts), starting and fronting an app. An app is its executable: the id is the path, lower-cased, the
//! name is the file's own description. A Store app has no executable of its own and is listed as the shell that
//! hosts it (`ApplicationFrameHost`); the limit is real, not hidden.
#![allow(unsafe_code, reason = "Win32 calls through the windows crate; every block is one call with valid arguments")]
#![allow(clippy::cast_possible_truncation, clippy::cast_sign_loss, clippy::cast_possible_wrap, reason = "pixel rectangles and handles are plain numbers the system hands out")]

use std::{
    collections::HashSet,
    path::{Path, PathBuf},
};

use windows::{
    Win32::{
        Foundation::{HWND, LPARAM, RECT},
        Graphics::Dwm::{DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute},
        System::{
            Com::{CLSCTX_INPROC_SERVER, CoCreateInstance, IPersistFile, STGM_READ},
            Threading::{AttachThreadInput, GetCurrentThreadId},
        },
        UI::{
            Shell::{IShellLinkW, ShellExecuteW, ShellLink},
            WindowsAndMessaging::{BringWindowToTop, EnumWindows, GWL_EXSTYLE, GetForegroundWindow, GetWindowLongW, GetWindowRect, GetWindowTextW, IsIconic, IsWindowVisible, SW_RESTORE, SW_SHOWNOACTIVATE, SetForegroundWindow, ShowWindow, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW},
        },
    },
    core::{BOOL, PCWSTR, w},
};
use walkdir::WalkDir;

use super::{
    backend::{AppInfo, BResult, BackendError, WindowInfo},
    windows_geom::{PxRect, app_id, name_from_path, same_title},
    windows_proc::{display_name, exe_of, from_wide, hwnd, id_of, id_of_pid, owner_of, wide},
};

/// One top-level window, as the system lists it.
#[derive(Debug, Clone)]
pub(super) struct Win {
    pub(super) id: u64,
    pub(super) pid: u32,
    pub(super) title: String,
    /// What a person sees of the window: its frame without the invisible resize border.
    pub(super) rect: PxRect,
    pub(super) minimized: bool,
    /// A tool window, tooltip or non-activating popup: drawn, but not an app window a person would name.
    pub(super) auxiliary: bool,
}

unsafe extern "system" fn collect(h: HWND, l: LPARAM) -> BOOL {
    // SAFETY: `l` is the vector `top_windows` passed, alive for the whole enumeration.
    let list = unsafe { &mut *(l.0 as *mut Vec<u64>) };
    list.push(id_of(h));
    BOOL(1)
}

/// The visible frame of a window: the DWM extended bounds, else the plain window rectangle.
#[must_use]
pub(super) fn frame_of(h: HWND) -> Option<PxRect> {
    let mut r = RECT::default();
    // SAFETY: `r` is a valid out buffer of the size passed.
    unsafe {
        if DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, (&raw mut r).cast(), u32::try_from(size_of::<RECT>()).ok()?).is_err() {
            GetWindowRect(h, &raw mut r).ok()?;
        }
    }
    Some(PxRect { l: r.left, t: r.top, r: r.right, b: r.bottom })
}

fn title_of(h: HWND) -> String {
    let mut buf = [0_u16; 512];
    // SAFETY: the buffer is a valid slice.
    let n = unsafe { GetWindowTextW(h, &mut buf) };
    from_wide(buf.get(..usize::try_from(n).unwrap_or(0)).unwrap_or(&[]))
}

/// Every window that is drawn on the desktop, **top of the stacking order first**. Cloaked windows (another
/// virtual desktop, a suspended Store app) are left out.
#[must_use]
pub(super) fn top_windows() -> Vec<Win> {
    let mut ids: Vec<u64> = Vec::new();
    // SAFETY: the callback only pushes onto the vector for the duration of the call.
    let _ = unsafe { EnumWindows(Some(collect), LPARAM((&raw mut ids) as isize)) };
    ids.into_iter()
        .filter_map(|id| {
            let h = hwnd(id);
            // SAFETY: plain queries on a handle the system just listed.
            let (visible, minimized, ex, cloaked) = unsafe {
                let mut cloaked = 0_u32;
                let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, (&raw mut cloaked).cast(), 4);
                (IsWindowVisible(h).as_bool(), IsIconic(h).as_bool(), GetWindowLongW(h, GWL_EXSTYLE) as u32, cloaked != 0)
            };
            if !visible || cloaked {
                return None;
            }
            let rect = frame_of(h)?;
            if rect.is_empty() && !minimized {
                return None;
            }
            Some(Win { id, pid: owner_of(h).0, title: title_of(h), rect, minimized, auxiliary: ex & (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0) != 0 })
        })
        .collect()
}

/// The windows a person would call an app's windows: not tool windows, not slivers.
fn app_windows_of(wins: &[Win]) -> impl Iterator<Item = &Win> {
    wins.iter().filter(|w| !w.auxiliary && ((w.rect.width() >= 16 && w.rect.height() >= 16) || w.minimized) && (!w.title.is_empty() || !w.minimized))
}

fn info_of(pid: u32, title_hint: &str) -> AppInfo {
    let exe = exe_of(pid);
    let id = exe.as_deref().map_or_else(|| format!("pid:{pid}"), app_id);
    let name = exe.as_deref().map_or_else(|| title_hint.to_owned(), display_name);
    let is_self = pid == std::process::id() || exe.as_deref().and_then(|e| std::env::current_exe().ok().map(|me| app_id(&me.to_string_lossy()) == app_id(e))).unwrap_or(false);
    AppInfo { id, name: if name.is_empty() { "Unknown".to_owned() } else { name }, pid, is_self }
}

/// The apps with a window on the desktop, one row each, in stacking order.
#[must_use]
pub(super) fn list_apps() -> Vec<AppInfo> {
    let wins = top_windows();
    let mut seen: HashSet<String> = HashSet::new();
    let mut out = Vec::new();
    for w in app_windows_of(&wins) {
        let info = info_of(w.pid, &w.title);
        if seen.insert(info.id.clone()) {
            out.push(info);
        }
    }
    out
}

/// The app in front.
#[must_use]
pub(super) fn frontmost() -> Option<AppInfo> {
    // SAFETY: a plain query.
    let h = unsafe { GetForegroundWindow() };
    if h.0.is_null() {
        return None;
    }
    let (pid, _) = owner_of(h);
    (pid != 0).then(|| info_of(pid, &title_of(h)))
}

/// The windows of an app id, top first. A minimized window is listed only when it has a title.
#[must_use]
pub(super) fn windows_of(app: &str) -> Vec<Win> {
    let wins = top_windows();
    app_windows_of(&wins).filter(|w| id_of_pid(w.pid) == app).cloned().collect()
}

/// The windows of an app as the trait lists them.
#[must_use]
pub(super) fn app_windows(app: &str) -> Vec<WindowInfo> {
    let mut first = true;
    windows_of(app)
        .into_iter()
        .map(|w| {
            let main = !w.minimized && std::mem::take(&mut first);
            WindowInfo { id: w.id, app: app.to_owned(), title: w.title, frame: w.rect.frame(), on_screen: !w.minimized, main }
        })
        .collect()
}

/// A window by id, as long as it is still there.
///
/// # Errors
/// `AxWindowUnresolvable` when the window is gone.
pub(super) fn window(id: u64) -> BResult<Win> {
    top_windows().into_iter().find(|w| w.id == id).or_else(|| {
        // A minimized window is not drawn, so it is not in the visible list: ask for it by handle.
        let h = hwnd(id);
        // SAFETY: plain queries.
        let alive = unsafe { windows::Win32::UI::WindowsAndMessaging::IsWindow(Some(h)).as_bool() };
        alive.then(|| Win { id, pid: owner_of(h).0, title: title_of(h), rect: frame_of(h).unwrap_or(PxRect::new(0, 0, 0, 0)), minimized: unsafe { IsIconic(h).as_bool() }, auxiliary: false })
    })
    .ok_or_else(|| BackendError::AxWindowUnresolvable(format!("window {id} is gone")))
}

fn start_menu_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for var in ["ProgramData", "APPDATA"] {
        if let Some(base) = std::env::var_os(var) {
            dirs.push(PathBuf::from(base).join(r"Microsoft\Windows\Start Menu\Programs"));
        }
    }
    dirs
}

/// The Start menu shortcut whose name is `query`, else the first whose name starts with it.
fn find_shortcut(query: &str) -> Option<PathBuf> {
    let q = query.trim().to_lowercase();
    let lnks: Vec<(String, PathBuf)> = start_menu_dirs()
        .into_iter()
        .flat_map(|d| WalkDir::new(d).max_depth(4).into_iter().flatten())
        .filter(|e| e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk")))
        .map(|e| (e.path().file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default(), e.into_path()))
        .collect();
    lnks.iter().find(|(n, _)| *n == q).or_else(|| lnks.iter().find(|(n, _)| n.starts_with(&q))).map(|(_, p)| p.clone())
}

/// What a shortcut starts: its target path, empty for a Store app.
fn shortcut_target(lnk: &Path) -> Option<String> {
    let path = wide(&lnk.to_string_lossy());
    // SAFETY: COM is initialised on this thread by the backend; the buffer is the longest path the API takes.
    unsafe {
        let shell: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        let file: IPersistFile = windows::core::Interface::cast(&shell).ok()?;
        file.Load(PCWSTR(path.as_ptr()), STGM_READ).ok()?;
        let mut buf = [0_u16; 520];
        shell.GetPath(&mut buf, std::ptr::null_mut(), 0).ok()?;
        let target = from_wide(&buf);
        (!target.is_empty()).then_some(target)
    }
}

/// An app by id or name: running ones first, then installed ones (so `open_application` can start it).
///
/// # Errors
/// `NotFound` when nothing running or installed matches.
pub(super) fn resolve(query: &str) -> BResult<AppInfo> {
    let q = query.trim();
    let key = app_id(q);
    let running = list_apps();
    let found = running
        .iter()
        .find(|a| a.id == key)
        .or_else(|| running.iter().find(|a| same_title(&a.name, q)))
        .or_else(|| running.iter().find(|a| name_from_path(&a.id).eq_ignore_ascii_case(q.trim_end_matches(".exe"))));
    if let Some(a) = found {
        return Ok(a.clone());
    }
    if Path::new(q).is_file() {
        return Ok(AppInfo { id: key, name: display_name(q), pid: 0, is_self: false });
    }
    let lnk = find_shortcut(q).ok_or_else(|| BackendError::NotFound(format!("no app called \"{query}\" is running or installed")))?;
    let name = lnk.file_stem().map_or_else(|| q.to_owned(), |s| s.to_string_lossy().into_owned());
    let id = shortcut_target(&lnk).map_or_else(|| app_id(&lnk.to_string_lossy()), |t| app_id(&t));
    Ok(AppInfo { id, name, pid: 0, is_self: false })
}

/// Starts the app without taking the focus where the app allows it.
///
/// # Errors
/// `NotFound` when it is not installed, `Failed` when the shell refuses.
pub(super) fn open(app: &AppInfo) -> BResult<()> {
    let target = if Path::new(&app.id).is_file() || Path::new(&app.id).extension().is_some_and(|e| e.eq_ignore_ascii_case("lnk")) { PathBuf::from(&app.id) } else { find_shortcut(&app.name).ok_or_else(|| BackendError::NotFound(format!("{} is not installed", app.name)))? };
    let file = wide(&target.to_string_lossy());
    // SAFETY: both strings are NUL-ended and outlive the call. A result above 32 is success, by the API's contract.
    let code = unsafe { ShellExecuteW(None, w!("open"), PCWSTR(file.as_ptr()), None, None, SW_SHOWNOACTIVATE) };
    if code.0 as usize > 32 { Ok(()) } else { Err(BackendError::Failed(format!("{} did not open (the shell answered {})", app.name, code.0 as usize))) }
}

/// Brings an app's first window to the front. Windows only lets the foreground app do this, so the thread
/// borrows the foreground thread's input state for the call.
///
/// # Errors
/// `NotFound` when the app has no window.
pub(super) fn focus(app: &str) -> BResult<()> {
    let win = windows_of(app).into_iter().next().ok_or_else(|| BackendError::NotFound(format!("{app} has no window to bring forward")))?;
    let h = hwnd(win.id);
    // SAFETY: plain window calls; the thread input is detached again before returning.
    unsafe {
        if IsIconic(h).as_bool() {
            let _ = ShowWindow(h, SW_RESTORE);
        }
        let fg = GetForegroundWindow();
        let (_, fg_thread) = owner_of(fg);
        let me = GetCurrentThreadId();
        let attached = fg_thread != 0 && fg_thread != me && AttachThreadInput(me, fg_thread, true).as_bool();
        let _ = BringWindowToTop(h);
        let ok = SetForegroundWindow(h).as_bool();
        if attached {
            let _ = AttachThreadInput(me, fg_thread, false);
        }
        if ok { Ok(()) } else { Err(BackendError::Failed("Windows would not bring the window forward (another app holds the foreground)".to_owned())) }
    }
}
