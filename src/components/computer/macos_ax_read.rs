//! macOS: a window's elements, read in batches. Asking for one attribute at a time is one message to the app each, and
//! a busy window has hundreds of elements with seven attributes.
#![allow(unsafe_code, reason = "one Accessibility call through the objc2 bindings, with a valid out pointer")]

use std::ptr::NonNull;

use objc2_application_services::{AXCopyMultipleAttributeOptions, AXError, AXUIElement, AXValueType};
use objc2_core_foundation::{CFArray, CFRetained, CFString, CFType, Type as _};

use super::{
    backend::Element,
    macos_ax::{Handle, elements_in, frame_from, is_password, pair, text_of},
};

const MAX_NODES: usize = 500;
const MAX_DEPTH: usize = 16;

/// Many attributes in one message to the app, in the order asked. One by one, a window of 300 elements takes 2,000
/// messages. An attribute the element lacks comes as an error value, which is neither a text, a list nor a pair.
fn attrs<const N: usize>(el: &AXUIElement, names: [&str; N]) -> [Option<CFRetained<CFType>>; N] {
    let keys = CFArray::from_retained_objects(&names.map(CFString::from_str));
    let mut out: *const CFArray = std::ptr::null();
    // SAFETY: the keys are strings and `out` is a valid out pointer; on success the call hands back a retained array.
    let err = unsafe { el.copy_multiple_attribute_values(keys.as_opaque(), AXCopyMultipleAttributeOptions(0), NonNull::from(&mut out)) };
    let Some(p) = NonNull::new(out.cast_mut()).filter(|_| err == AXError::Success) else { return [const { None }; N] };
    // SAFETY: the array is owned by us and holds CoreFoundation values.
    let values: CFRetained<CFArray<CFType>> = unsafe { CFRetained::cast_unchecked(CFRetained::from_raw(p)) };
    let mut values = values.iter();
    std::array::from_fn(|_| values.next())
}

fn text(v: Option<CFRetained<CFType>>) -> Option<String> {
    v?.downcast::<CFString>().ok().map(|s| s.to_string()).filter(|s| !s.is_empty())
}

/// One element as the agent sees it, and its children. The value of a password field is never read.
fn read(el: &AXUIElement, index: u32) -> (Element, Vec<CFRetained<AXUIElement>>) {
    let [role, subrole, title, about, pos, size, kids] = attrs(el, ["AXRole", "AXSubrole", "AXTitle", "AXDescription", "AXPosition", "AXSize", "AXChildren"]);
    let subrole = text(subrole);
    let is_password = is_password(subrole.as_deref());
    let role = text(role);
    // Without a role nothing was read, so it may be a password field.
    let keep_out = is_password || role.is_none();
    let mut title = text(title).or_else(|| text(about)).or_else(|| if keep_out { None } else { text_of(el, "AXValue") }).unwrap_or_default();
    if title.chars().count() > 120 {
        title = title.chars().take(120).collect();
    }
    let frame = match (pair(pos, AXValueType::CGPoint), pair(size, AXValueType::CGSize)) {
        (Some(p), Some(s)) => frame_from(p, s),
        _ => [0.0; 4],
    };
    // Its actions are one more message each and nobody reads them from a list; a click asks for them itself.
    (Element { index, role: role.unwrap_or_default(), subrole, title, frame, is_password, actions: Vec::new() }, elements_in(kids))
}

/// One element as the agent sees it.
#[must_use]
pub(super) fn describe(el: &AXUIElement, index: u32) -> Element {
    read(el, index).0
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
        let (element, kids) = read(&el, u32::try_from(elements.len()).unwrap_or(u32::MAX));
        elements.push(element);
        if depth < MAX_DEPTH {
            stack.extend(kids.into_iter().rev().map(|k| (k, depth + 1)));
        }
        handles.push(Handle(el));
    }
    (elements, handles)
}
