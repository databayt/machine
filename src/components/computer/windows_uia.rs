//! Windows: UI Automation. Reads an app's window as a tree of elements (the control view), keeps the elements
//! so an `element_index` means what it meant when listed, and runs the patterns an element offers: invoke,
//! toggle, select, expand, set value, scroll. COM is already initialised on the calling thread by the backend;
//! the elements are free-threaded (the multi-threaded apartment), so they may be used from any of its threads.
#![allow(unsafe_code, reason = "UI Automation COM calls through the windows crate; every block is one call")]
#![allow(clippy::cast_possible_truncation, clippy::cast_sign_loss, clippy::cast_possible_wrap, reason = "pixel rectangles and counts are small plain numbers")]

use std::{
    collections::{HashMap, VecDeque},
    sync::{Mutex, OnceLock, PoisonError},
};

use windows::{
    Win32::{
        Foundation::{HWND, POINT},
        System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance},
        UI::{
            Accessibility::{
                CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationExpandCollapsePattern, IUIAutomationInvokePattern, IUIAutomationScrollPattern, IUIAutomationSelectionItemPattern, IUIAutomationTogglePattern,
                IUIAutomationValuePattern, ScrollAmount_NoAmount, ScrollAmount_SmallDecrement, ScrollAmount_SmallIncrement, UIA_ExpandCollapsePatternId, UIA_InvokePatternId, UIA_ScrollPatternId, UIA_SelectionItemPatternId, UIA_TogglePatternId,
                UIA_ValuePatternId,
            },
            WindowsAndMessaging::IsWindow,
        },
    },
    core::{BSTR, Interface},
};

use super::{
    backend::{BResult, BackendError, Element},
    scale::Pt,
    windows_geom::{PxRect, same_title},
    windows_proc::{hwnd, owner_of, require_drivable},
    windows_roles::{action_names, role_name, title_or_value},
};

const MAX_NODES: usize = 500;
const MAX_DEPTH: usize = 16;
const CACHE_WINDOWS: usize = 16;

/// A UI Automation element that may travel between threads of the multi-threaded apartment.
#[derive(Clone)]
pub(super) struct El(pub(super) IUIAutomationElement);

// SAFETY: UI Automation objects are free-threaded: the client side is marshalled by the system and every thread
// of the process that called `CoInitializeEx(COINIT_MULTITHREADED)` may use them.
unsafe impl Send for El {}
// SAFETY: as above; calls on one element are independent requests to the app.
unsafe impl Sync for El {}

struct Auto(IUIAutomation);
// SAFETY: the automation object is free-threaded (see `El`).
unsafe impl Send for Auto {}
// SAFETY: as above.
unsafe impl Sync for Auto {}

pub(super) fn automation() -> BResult<&'static IUIAutomation> {
    static AUTO: OnceLock<Auto> = OnceLock::new();
    if let Some(a) = AUTO.get() {
        return Ok(&a.0);
    }
    // SAFETY: COM is initialised on this thread by the backend.
    let made: IUIAutomation = unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER) }.map_err(|e| BackendError::Failed(format!("UI Automation is not available: {e}")))?;
    Ok(&AUTO.get_or_init(|| Auto(made)).0)
}

/// The latest tree of each window, so an element index means what it meant when listed.
#[derive(Default)]
pub(super) struct Cache(Mutex<HashMap<u64, Vec<El>>>);

impl Cache {
    fn put(&self, window: u64, els: Vec<El>) {
        let mut m = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if m.len() >= CACHE_WINDOWS && !m.contains_key(&window) {
            m.clear();
        }
        m.insert(window, els);
    }

    /// The element of the latest tree of `window`.
    ///
    /// # Errors
    /// `NotFound` when the window has no tree yet, or no such index.
    pub(super) fn get(&self, window: u64, index: u32) -> BResult<El> {
        let m = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        m.get(&window).and_then(|v| v.get(usize::try_from(index).ok()?)).cloned().ok_or_else(|| BackendError::NotFound(format!("element {index} is not in the latest list of window {window}: take a new app_screenshot")))
    }

    /// Reads the window's tree and remembers its elements.
    ///
    /// # Errors
    /// `AxWindowUnresolvable` when the window is gone, `PermissionDenied` for an elevated app.
    pub(super) fn tree(&self, window: u64) -> BResult<Vec<Element>> {
        let root = window_root(window)?;
        let (elements, handles) = walk(&root)?;
        self.put(window, handles);
        Ok(elements)
    }
}

/// The element of a window handle, after checking the app may be driven at all.
///
/// # Errors
/// `AxWindowUnresolvable` when the window is gone, `PermissionDenied` for an elevated app.
pub(super) fn window_root(window: u64) -> BResult<El> {
    let h: HWND = hwnd(window);
    // SAFETY: a plain query.
    if !unsafe { IsWindow(Some(h)) }.as_bool() {
        return Err(BackendError::AxWindowUnresolvable(format!("window {window} is gone")));
    }
    require_drivable(owner_of(h).0)?;
    // SAFETY: a valid automation object and a window handle just checked.
    unsafe { automation()?.ElementFromHandle(h) }.map(El).map_err(|e| BackendError::AxWindowUnresolvable(format!("window {window} has no UI Automation element ({e}): it may be minimized or an app that does not expose one")))
}

fn text(b: windows::core::Result<BSTR>) -> String {
    b.map(|s| s.to_string()).unwrap_or_default()
}

/// The frame of an element in physical pixels; all zeros when it has none.
#[must_use]
pub(super) fn frame_of(el: &El) -> [f64; 4] {
    // SAFETY: a plain property read.
    unsafe { el.0.CurrentBoundingRectangle() }.map_or([0.0; 4], |r| PxRect { l: r.left, t: r.top, r: r.right, b: r.bottom }.frame())
}

/// The middle of a frame.
#[must_use]
pub(super) fn center(f: [f64; 4]) -> Pt {
    Pt { x: f[0] + f[2] / 2.0, y: f[1] + f[3] / 2.0 }
}

fn supports<T: Interface>(el: &El, id: windows::Win32::UI::Accessibility::UIA_PATTERN_ID) -> bool {
    // SAFETY: a plain query of the patterns the element offers.
    unsafe { el.0.GetCurrentPatternAs::<T>(id) }.is_ok()
}

/// The element as the agent sees it. The value of a password field is never read.
#[must_use]
pub(super) fn describe(el: &El, index: u32) -> Element {
    // SAFETY: plain property reads.
    let (control, name, password) = unsafe { (el.0.CurrentControlType().map_or(0, |c| c.0), text(el.0.CurrentName()), el.0.CurrentIsPassword().is_ok_and(|b| b.as_bool())) };
    let value = if name.is_empty() && !password { value_of(el).unwrap_or_default() } else { String::new() };
    let actions = action_names(
        supports::<IUIAutomationInvokePattern>(el, UIA_InvokePatternId),
        supports::<IUIAutomationTogglePattern>(el, UIA_TogglePatternId),
        supports::<IUIAutomationSelectionItemPattern>(el, UIA_SelectionItemPatternId),
        supports::<IUIAutomationExpandCollapsePattern>(el, UIA_ExpandCollapsePatternId),
        supports::<IUIAutomationValuePattern>(el, UIA_ValuePatternId),
        supports::<IUIAutomationScrollPattern>(el, UIA_ScrollPatternId),
    );
    Element { index, role: role_name(control).to_owned(), subrole: password.then(|| "password".to_owned()), title: title_or_value(&name, &value, password), frame: frame_of(el), is_password: password, actions }
}

/// The control type of an element.
#[must_use]
pub(super) fn control_of(el: &El) -> i32 {
    // SAFETY: a plain property read.
    unsafe { el.0.CurrentControlType() }.map_or(0, |c| c.0)
}

/// The name of an element.
#[must_use]
pub(super) fn name_of(el: &El) -> String {
    // SAFETY: a plain property read.
    text(unsafe { el.0.CurrentName() })
}

pub(super) fn children(el: &El) -> Vec<El> {
    let Ok(auto) = automation() else { return Vec::new() };
    // SAFETY: plain tree-walker calls on live elements.
    unsafe {
        let Ok(walker) = auto.ControlViewWalker() else { return Vec::new() };
        let mut out = Vec::new();
        let mut next = walker.GetFirstChildElement(&el.0).ok();
        while let Some(k) = next {
            next = walker.GetNextSiblingElement(&k).ok();
            out.push(El(k));
            if out.len() >= MAX_NODES {
                break;
            }
        }
        out
    }
}

/// The tree under `root`, depth first, in reading order, at most [`MAX_NODES`] elements [`MAX_DEPTH`] deep.
///
/// # Errors
/// `Failed` when UI Automation is not available.
pub(super) fn walk(root: &El) -> BResult<(Vec<Element>, Vec<El>)> {
    automation()?;
    let (mut elements, mut handles) = (Vec::new(), Vec::new());
    let mut stack = vec![(root.clone(), 0_usize)];
    while let Some((el, depth)) = stack.pop() {
        if elements.len() >= MAX_NODES {
            break;
        }
        elements.push(describe(&el, u32::try_from(elements.len()).unwrap_or(u32::MAX)));
        if depth < MAX_DEPTH {
            stack.extend(children(&el).into_iter().rev().map(|k| (k, depth + 1)));
        }
        handles.push(el);
    }
    Ok((elements, handles))
}

/// The element under a screen point, inside the process of `window`.
#[must_use]
pub(super) fn at_point(p: Pt) -> Option<El> {
    // SAFETY: a plain hit test.
    unsafe { automation().ok()?.ElementFromPoint(POINT { x: p.x.round() as i32, y: p.y.round() as i32 }) }.ok().map(El)
}

/// The element with the keyboard focus, system wide.
#[must_use]
pub(super) fn focused() -> Option<El> {
    // SAFETY: a plain query.
    unsafe { automation().ok()?.GetFocusedElement() }.ok().map(El)
}

/// The process that owns an element.
#[must_use]
pub(super) fn pid_of(el: &El) -> u32 {
    // SAFETY: a plain property read.
    unsafe { el.0.CurrentProcessId() }.map_or(0, |p| u32::try_from(p).unwrap_or(0))
}

/// The native window handle of an element (0 for the ones with no window of their own).
#[must_use]
pub(super) fn native_window(el: &El) -> u64 {
    // SAFETY: a plain property read.
    unsafe { el.0.CurrentNativeWindowHandle() }.map_or(0, super::windows_proc::id_of)
}

/// Puts the keyboard focus on an element (best effort).
pub(super) fn focus(el: &El) {
    // SAFETY: a plain call.
    let _ = unsafe { el.0.SetFocus() };
}

/// The text value of an element, when it has one.
#[must_use]
pub(super) fn value_of(el: &El) -> Option<String> {
    // SAFETY: a plain pattern call.
    unsafe { el.0.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId).ok()?.CurrentValue() }.ok().map(|b| b.to_string())
}
