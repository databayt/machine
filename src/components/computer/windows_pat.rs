//! Windows: what an element can be told to do, through the UI Automation patterns it offers: invoke, toggle,
//! select, expand, set a value, scroll. Each function says whether the element took it, so the caller can fall
//! back to posted window messages.
#![allow(unsafe_code, reason = "UI Automation COM calls through the windows crate; every block is one call")]

use windows::{
    Win32::UI::Accessibility::{
        IUIAutomationExpandCollapsePattern, IUIAutomationInvokePattern, IUIAutomationScrollPattern, IUIAutomationSelectionItemPattern, IUIAutomationTogglePattern, IUIAutomationValuePattern, ScrollAmount_NoAmount, ScrollAmount_SmallDecrement,
        ScrollAmount_SmallIncrement, UIA_ExpandCollapsePatternId, UIA_InvokePatternId, UIA_ScrollPatternId, UIA_SelectionItemPatternId, UIA_TogglePatternId, UIA_ValuePatternId,
    },
    core::BSTR,
};

use super::windows_uia::El;

/// A left click as the element's own pattern: invoke, toggle, select, or expand, in that order. `false` when it
/// offers none (the caller then posts the mouse messages).
pub(super) fn press(el: &El) -> bool {
    // SAFETY: plain pattern calls on a live element.
    unsafe {
        if let Ok(p) = el.0.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId) {
            return p.Invoke().is_ok();
        }
        if let Ok(p) = el.0.GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId) {
            return p.Toggle().is_ok();
        }
        if let Ok(p) = el.0.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId) {
            return p.Select().is_ok();
        }
        if let Ok(p) = el.0.GetCurrentPatternAs::<IUIAutomationExpandCollapsePattern>(UIA_ExpandCollapsePatternId) {
            return p.Expand().is_ok();
        }
    }
    false
}

/// Opens a menu or an expandable element.
pub(super) fn expand(el: &El) -> bool {
    // SAFETY: a plain pattern call.
    unsafe { el.0.GetCurrentPatternAs::<IUIAutomationExpandCollapsePattern>(UIA_ExpandCollapsePatternId).and_then(|p| p.Expand()).is_ok() }
}

/// Appends text to an element's value with its value pattern. `false` when it has none or is read only.
pub(super) fn append_value(el: &El, add: &str) -> bool {
    // SAFETY: plain pattern calls on a live element.
    unsafe {
        let Ok(p) = el.0.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId) else { return false };
        if p.CurrentIsReadOnly().is_ok_and(|b| b.as_bool()) {
            return false;
        }
        let old = p.CurrentValue().map(|b| b.to_string()).unwrap_or_default();
        p.SetValue(&BSTR::from(format!("{old}{add}"))).is_ok()
    }
}

/// Scrolls an element with its scroll pattern by `dx` and `dy` small steps (`dy > 0` down, `dx > 0` right).
/// `false` when it does not scroll.
pub(super) fn scroll(el: &El, dx: i32, dy: i32) -> bool {
    let step = |n: i32| if n > 0 { ScrollAmount_SmallIncrement } else if n < 0 { ScrollAmount_SmallDecrement } else { ScrollAmount_NoAmount };
    // SAFETY: plain pattern calls on a live element.
    unsafe {
        let Ok(p) = el.0.GetCurrentPatternAs::<IUIAutomationScrollPattern>(UIA_ScrollPatternId) else { return false };
        for _ in 0..dx.unsigned_abs().clamp(0, 50).max(u32::from(dx == 0)) {
            if p.Scroll(step(dx), ScrollAmount_NoAmount).is_err() {
                return false;
            }
            if dx == 0 {
                break;
            }
        }
        for _ in 0..dy.unsigned_abs().clamp(0, 50).max(u32::from(dy == 0)) {
            if p.Scroll(ScrollAmount_NoAmount, step(dy)).is_err() {
                return false;
            }
            if dy == 0 {
                break;
            }
        }
        true
    }
}

