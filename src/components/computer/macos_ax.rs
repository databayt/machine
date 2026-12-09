//! macOS: Accessibility. Reads an app's window as a tree of elements, finds the AX window that goes with a
//! `CGWindowID` (by owner, frame and title: the id itself is not public), and walks the menu bar. Public
//! `AXUIElement` calls only. Every call sets a short messaging timeout, so a stuck app cannot hold Kun.
#![allow(unsafe_code, reason = "Accessibility calls through the objc2 bindings; every block is one call with a valid out pointer")]

use std::{collections::HashMap, ptr::NonNull, sync::{Mutex, PoisonError}, thread::sleep, time::Duration};

use objc2_application_services::{AXError, AXIsProcessTrusted, AXUIElement, AXValue, AXValueType};
use objc2_core_foundation::{CFArray, CFBoolean, CFRetained, CFString, CFType, Type as _};

use super::{
    backend::{BResult, BackendError, Element},
    macos_apps::{self, Rec},
    macos_keys::same_title,
};

const MAX_NODES: usize = 500;
const MAX_DEPTH: usize = 16;
const CACHE_WINDOWS: usize = 16;
const TIMEOUT_SECS: f32 = 1.5;
/// How far apart (points) two frames of the same window may be.
const FRAME_TOLERANCE: f64 = 2.5;

/// Whether the app has the Accessibility grant (asks nothing, shows no prompt).
#[must_use]
pub(super) fn trusted() -> bool {
    // SAFETY: a plain query with no arguments.
    unsafe { AXIsProcessTrusted() }
}

/// An element kept from the last tree of a window, so `Target::Element(i)` lands on the element that was listed.
pub(super) struct Handle(pub(super) CFRetained<AXUIElement>);

// SAFETY: an `AXUIElement` is a thread-safe CoreFoundation reference (the Accessibility API may be called from
// any thread), and the cache lets one call use a handle at a time.
unsafe impl Send for Handle {}

/// The handles of the latest tree per window.
#[derive(Default)]
pub(super) struct Cache(Mutex<HashMap<u64, Vec<Handle>>>);

impl Cache {
    fn put(&self, window: u64, handles: Vec<Handle>) {
        let mut m = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if m.len() >= CACHE_WINDOWS && !m.contains_key(&window) {
            m.clear();
        }
        m.insert(window, handles);
    }

    /// The element of the latest tree of `window`.
    ///
    /// # Errors
    /// `NotFound` when the window has no tree yet, or no such index.
    pub(super) fn get(&self, window: u64, index: u32) -> BResult<CFRetained<AXUIElement>> {
        let m = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        m.get(&window).and_then(|v| v.get(usize::try_from(index).ok()?)).map(|h| h.0.retain()).ok_or_else(|| BackendError::NotFound(format!("element {index} is not in the latest list of window {window}: take a new app_screenshot")))
    }

    /// Reads the window's tree and remembers its elements.
    ///
    /// # Errors
    /// `PermissionDenied` without Accessibility, `AxWindowUnresolvable` when the AX window cannot be found.
    pub(super) fn tree(&self, window: u64) -> BResult<Vec<Element>> {
        let (root, _, _) = window_element(window)?;
        let (elements, handles) = walk(&root);
        self.put(window, handles);
        Ok(elements)
    }
}

fn attr(el: &AXUIElement, name: &str) -> Option<CFRetained<CFType>> {
    let key = CFString::from_str(name);
    let mut out: *const CFType = std::ptr::null();
    // SAFETY: `out` is a valid out pointer; on success the call hands back a retained value.
    let err = unsafe { el.copy_attribute_value(&key, NonNull::from(&mut out)) };
    if err != AXError::Success {
        return None;
    }
    // SAFETY: a non-null value from a successful copy is owned by the caller.
    NonNull::new(out.cast_mut()).map(|p| unsafe { CFRetained::from_raw(p) })
}

/// A string attribute (`AXRole`, `AXTitle`, ...).
#[must_use]
pub(super) fn text_of(el: &AXUIElement, name: &str) -> Option<String> {
    attr(el, name)?.downcast::<CFString>().ok().map(|s| s.to_string()).filter(|s| !s.is_empty())
}

fn flag_of(el: &AXUIElement, name: &str) -> Option<bool> {
    attr(el, name)?.downcast::<CFBoolean>().ok().map(|b| b.as_bool())
}

fn elements_of(el: &AXUIElement, name: &str) -> Vec<CFRetained<AXUIElement>> {
    let Some(array) = attr(el, name).and_then(|v| v.downcast::<CFArray>().ok()) else { return Vec::new() };
    // SAFETY: the Accessibility array attributes hold `AXUIElement`s.
    let array: CFRetained<CFArray<AXUIElement>> = unsafe { CFRetained::cast_unchecked(array) };
    array.to_vec()
}

fn pair_of(el: &AXUIElement, name: &str, kind: AXValueType) -> Option<(f64, f64)> {
    let value = attr(el, name)?.downcast::<AXValue>().ok()?;
    let mut raw = [0.0_f64; 2];
    // SAFETY: `raw` is the size of a `CGPoint` and of a `CGSize`, the two kinds asked for.
    let ok = unsafe { value.value(kind, NonNull::from(&mut raw).cast()) };
    ok.then_some((raw[0], raw[1]))
}

/// A frame from an AX position and size (both already in global top-left points).
#[must_use]
pub(super) fn frame_from(pos: (f64, f64), size: (f64, f64)) -> [f64; 4] {
    [pos.0, pos.1, size.0.max(0.0), size.1.max(0.0)]
}

/// The frame of an element in global points; all zeros when it has none.
#[must_use]
pub(super) fn frame_of(el: &AXUIElement) -> [f64; 4] {
    match (pair_of(el, "AXPosition", AXValueType::CGPoint), pair_of(el, "AXSize", AXValueType::CGSize)) {
        (Some(p), Some(s)) => frame_from(p, s),
        _ => [0.0; 4],
    }
}

/// The middle of a frame.
#[must_use]
pub(super) fn center(frame: [f64; 4]) -> super::scale::Pt {
    super::scale::Pt { x: frame[0] + frame[2] / 2.0, y: frame[1] + frame[3] / 2.0 }
}

/// A password field by AX subrole.
#[must_use]
pub(super) fn is_password(subrole: Option<&str>) -> bool {
    subrole == Some("AXSecureTextField")
}

/// Whether two frames are the same window, within a couple of points.
#[must_use]
pub(super) fn frames_match(a: [f64; 4], b: [f64; 4]) -> bool {
    a.iter().zip(b).all(|(x, y)| (x - y).abs() <= FRAME_TOLERANCE)
}

/// The action names an element offers.
#[must_use]
pub(super) fn actions_of(el: &AXUIElement) -> Vec<String> {
    let mut out: *const CFArray = std::ptr::null();
    // SAFETY: `out` is a valid out pointer; on success the call hands back a retained array.
    let err = unsafe { el.copy_action_names(NonNull::from(&mut out)) };
    let Some(p) = NonNull::new(out.cast_mut()).filter(|_| err == AXError::Success) else { return Vec::new() };
    // SAFETY: the array is owned by us and holds strings.
    let array: CFRetained<CFArray<CFString>> = unsafe { CFRetained::cast_unchecked(CFRetained::from_raw(p)) };
    array.iter().map(|s| s.to_string()).collect()
}

/// One element as the agent sees it. The value of a password field is never read.
#[must_use]
pub(super) fn describe(el: &AXUIElement, index: u32) -> Element {
    let subrole = text_of(el, "AXSubrole");
    let password = is_password(subrole.as_deref());
    let mut title = text_of(el, "AXTitle").or_else(|| text_of(el, "AXDescription")).or_else(|| if password { None } else { text_of(el, "AXValue") }).unwrap_or_default();
    if title.chars().count() > 120 {
        title = title.chars().take(120).collect();
    }
    Element { index, role: text_of(el, "AXRole").unwrap_or_default(), subrole, title, frame: frame_of(el), is_password: password, actions: actions_of(el) }
}

/// The tree under `root`, depth first, in reading order, at most [`MAX_NODES`] elements [`MAX_DEPTH`] deep.
#[must_use]
pub(super) fn walk(root: &AXUIElement) -> (Vec<Element>, Vec<Handle>) {
    let (mut elements, mut handles) = (Vec::new(), Vec::new());
    let mut stack = vec![(root.retain(), 0_usize)];
    while let Some((el, depth)) = stack.pop() {
        if elements.len() >= MAX_NODES {
            break;
        }
        elements.push(describe(&el, u32::try_from(elements.len()).unwrap_or(u32::MAX)));
        if depth < MAX_DEPTH {
            stack.extend(elements_of(&el, "AXChildren").into_iter().rev().map(|k| (k, depth + 1)));
        }
        handles.push(Handle(el));
    }
    (elements, handles)
}

/// The application element of a process, with a short messaging timeout.
#[must_use]
pub(super) fn app_element(pid: i32) -> CFRetained<AXUIElement> {
    // SAFETY: creating an application element is always valid; the timeout is a plain setter.
    unsafe {
        let el = AXUIElement::new_application(pid);
        let _ = el.set_messaging_timeout(TIMEOUT_SECS);
        el
    }
}

/// The AX window that goes with a window id: same owner, same frame, preferring the same title.
///
/// # Errors
/// `PermissionDenied` without Accessibility, `AxWindowUnresolvable` when no AX window matches.
pub(super) fn window_element(window: u64) -> BResult<(CFRetained<AXUIElement>, i32, Rec)> {
    super::macos_input::require_trusted()?;
    let rec = macos_apps::window(window)?;
    let app = app_element(rec.pid);
    let candidates: Vec<_> = elements_of(&app, "AXWindows").into_iter().filter(|w| frames_match(frame_of(w), rec.frame)).collect();
    let pick = candidates.iter().find(|w| text_of(w, "AXTitle").unwrap_or_default() == rec.title).or_else(|| candidates.first()).map(|w| w.retain());
    pick.map(|w| (w, rec.pid, rec.clone())).ok_or_else(|| BackendError::AxWindowUnresolvable(format!("window {window} has no matching accessibility window (it may be on another desktop, minimized, or an app that does not expose one)")))
}

/// The element with the keyboard focus in an app.
#[must_use]
pub(super) fn focused_of(pid: i32) -> Option<CFRetained<AXUIElement>> {
    attr(&app_element(pid), "AXFocusedUIElement")?.downcast::<AXUIElement>().ok()
}

/// Sets an attribute; false when the element does not take it.
pub(super) fn set(el: &AXUIElement, name: &str, value: &CFType) -> bool {
    // SAFETY: both arguments are valid references.
    unsafe { el.set_attribute_value(&CFString::from_str(name), value) == AXError::Success }
}

/// Runs an action by name; false when it fails.
pub(super) fn perform(el: &AXUIElement, action: &str) -> bool {
    // SAFETY: both arguments are valid references.
    unsafe { el.perform_action(&CFString::from_str(action)) == AXError::Success }
}

/// Puts the keyboard focus on an element (best effort).
pub(super) fn focus(el: &AXUIElement) {
    let _ = set(el, "AXFocused", CFBoolean::new(true));
}

/// Brings an app to the front through Accessibility, and raises its first window.
pub(super) fn raise(pid: i32) {
    let app = app_element(pid);
    let _ = set(&app, "AXFrontmost", CFBoolean::new(true));
    if let Some(w) = elements_of(&app, "AXWindows").first() {
        let _ = perform(w, "AXRaise");
    }
}

/// Menu items under a menu bar item or a menu item: the children of its one `AXMenu`, or its own children.
fn menu_items(el: &AXUIElement) -> Vec<CFRetained<AXUIElement>> {
    let kids = elements_of(el, "AXChildren");
    match kids.as_slice() {
        [only] if text_of(only, "AXRole").as_deref() == Some("AXMenu") => elements_of(only, "AXChildren"),
        _ => kids,
    }
}

/// Chooses a menu item by its path (`["File", "Save"]`), reading the menu bar without opening menus where the
/// app lets it, and pressing only the last item.
///
/// # Errors
/// `PermissionDenied` without Accessibility, `NotFound` for a title that is not there, `Failed` for a disabled item.
pub(super) fn press_menu(pid: i32, path: &[String]) -> BResult<()> {
    super::macos_input::require_trusted()?;
    let bar = attr(&app_element(pid), "AXMenuBar").and_then(|v| v.downcast::<AXUIElement>().ok()).ok_or_else(|| BackendError::NotFound("this app has no menu bar to read".to_owned()))?;
    let mut current = bar;
    for (i, name) in path.iter().enumerate() {
        let find = |from: &AXUIElement| menu_items(from).into_iter().find(|m| text_of(m, "AXTitle").is_some_and(|t| same_title(&t, name)));
        let item = find(&current).or_else(|| {
            // Some apps fill a menu only when it opens: open it once and look again.
            let _ = perform(&current, "AXPress");
            sleep(Duration::from_millis(200));
            find(&current)
        });
        let item = item.ok_or_else(|| BackendError::NotFound(format!("no menu item \"{name}\" at step {} of the path", i + 1)))?;
        if i + 1 == path.len() {
            if flag_of(&item, "AXEnabled") == Some(false) {
                return Err(BackendError::Failed(format!("the menu item \"{name}\" is disabled")));
            }
            return if perform(&item, "AXPress") { Ok(()) } else { Err(BackendError::Failed(format!("the menu item \"{name}\" did not respond"))) };
        }
        current = item;
    }
    Err(BackendError::NotFound("the menu path is empty".to_owned()))
}

/// An element's point, for an `AXUIElement` hit-test at a position.
#[must_use]
pub(super) fn element_at(pid: i32, p: super::scale::Pt) -> Option<CFRetained<AXUIElement>> {
    let mut out: *const AXUIElement = std::ptr::null();
    // SAFETY: `out` is a valid out pointer; on success the call hands back a retained element.
    let err = unsafe { app_element(pid).copy_element_at_position(narrow(p.x), narrow(p.y), NonNull::from(&mut out)) };
    // SAFETY: a non-null element from a successful call is owned by us.
    NonNull::new(out.cast_mut()).filter(|_| err == AXError::Success).map(|p| unsafe { CFRetained::from_raw(p) })
}

#[allow(clippy::cast_possible_truncation, reason = "screen coordinates fit an f32 exactly enough for a hit test")]
fn narrow(v: f64) -> f32 {
    v as f32
}
