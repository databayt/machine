//! Windows: a menu item by path through UI Automation. The menu bar is read without opening menus where the
//! app lets it; Win32 popup menus are windows of their own, so after opening an item the next level is searched
//! under the item first, then in the menu windows of the same process.
#![allow(unsafe_code, reason = "UI Automation COM calls through the windows crate; every block is one call")]

use std::{collections::VecDeque, thread::sleep, time::Duration};

use windows::Win32::UI::Accessibility::IUIAutomation;

use super::{
    backend::{BResult, BackendError},
    windows_geom::same_title,
    windows_roles::{MENU, MENU_BAR, MENU_ITEM},
    windows_pat::{expand, press},
    windows_uia::{El, automation, children, control_of, name_of, pid_of, window_root},
};

const MAX_NODES: usize = 500;

/// A menu item by path (`["File", "Save"]`), reading the menu bar without opening menus where the app lets it,
/// and invoking only the last item. Win32 popup menus are windows of their own: after opening an item, the
/// next level is searched under the item first, then in the menu windows of the same process.
///
/// # Errors
/// `NotFound` for a title that is not there or an app with no menu bar, `Failed` for an item that will not act.
pub(super) fn press_menu(window: u64, pid: u32, path: &[String]) -> BResult<()> {
    let auto = automation()?;
    let root = window_root(window)?;
    let bar = find_first(&root, |e| control_of(e) == MENU_BAR, 6).ok_or_else(|| BackendError::NotFound("this app has no menu bar to read".to_owned()))?;
    let mut scope = bar;
    for (i, name) in path.iter().enumerate() {
        let wanted = |e: &El| control_of(e) == MENU_ITEM && same_title(&name_of(e), name);
        let found = find_first(&scope, wanted, 3).or_else(|| {
            expand(&scope);
            sleep(Duration::from_millis(250));
            find_first(&scope, wanted, 3).or_else(|| desktop_menus(auto, pid).and_then(|m| find_first(&m, wanted, 3)))
        });
        let item = found.ok_or_else(|| BackendError::NotFound(format!("no menu item \"{name}\" at step {} of the path", i + 1)))?;
        if i + 1 == path.len() {
            // SAFETY: a plain property read.
            if unsafe { item.0.CurrentIsEnabled() }.is_ok_and(|b| !b.as_bool()) {
                return Err(BackendError::Failed(format!("the menu item \"{name}\" is disabled")));
            }
            return if press(&item) { Ok(()) } else { Err(BackendError::Failed(format!("the menu item \"{name}\" did not respond"))) };
        }
        let _ = expand(&item) || press(&item);
        sleep(Duration::from_millis(250));
        scope = item;
    }
    Err(BackendError::NotFound("the menu path is empty".to_owned()))
}

/// The open popup menu of a process, which Win32 puts at the top of the desktop, not under its window.
fn desktop_menus(auto: &IUIAutomation, pid: u32) -> Option<El> {
    // SAFETY: plain tree calls from the desktop root.
    let root = unsafe { auto.GetRootElement() }.ok().map(El)?;
    children(&root).into_iter().find(|e| pid_of(e) == pid && control_of(e) == MENU)
}

/// The first element under `from` that `pick` accepts, breadth first, within `depth` levels.
fn find_first(from: &El, pick: impl Fn(&El) -> bool, depth: usize) -> Option<El> {
    let mut queue: VecDeque<(El, usize)> = VecDeque::from([(from.clone(), 0)]);
    let mut seen = 0;
    while let Some((el, d)) = queue.pop_front() {
        seen += 1;
        if seen > MAX_NODES {
            return None;
        }
        if d > 0 && pick(&el) {
            return Some(el);
        }
        if d < depth {
            queue.extend(children(&el).into_iter().map(|k| (k, d + 1)));
        }
    }
    None
}

