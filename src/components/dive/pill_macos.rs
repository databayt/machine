//! macOS: the pill's window. A panel that never becomes the active window, above other apps and over their full
//! screens, on every desktop. For now it holds one line of text, enough for `--dive-check`.

use objc2::{MainThreadMarker, MainThreadOnly, rc::Retained};
use objc2_app_kit::{NSBackingStoreType, NSColor, NSFont, NSPanel, NSScreen, NSTextField, NSWindowCollectionBehavior, NSWindowStyleMask};
use objc2_foundation::{NSPoint, NSRect, NSSize, NSString};

/// Above normal and full-screen windows (`NSStatusWindowLevel`).
const LEVEL: isize = 25;
const SIZE: NSSize = NSSize { width: 560.0, height: 64.0 };
/// How far below the top of the screen: under the menu bar and the notch.
const TOP: f64 = 60.0;

pub(super) struct Pill {
    panel: Retained<NSPanel>,
    label: Retained<NSTextField>,
}

impl Pill {
    /// Shows the panel without taking the focus.
    pub(super) fn show(mtm: MainThreadMarker, text: &str) -> Option<Self> {
        let screen = NSScreen::mainScreen(mtm)?.frame();
        let at = NSPoint { x: screen.origin.x + (screen.size.width - SIZE.width) / 2.0, y: screen.origin.y + screen.size.height - TOP - SIZE.height };
        let style = NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel;
        let panel = NSPanel::initWithContentRect_styleMask_backing_defer(NSPanel::alloc(mtm), NSRect { origin: at, size: SIZE }, style, NSBackingStoreType::Buffered, false);
        panel.setLevel(LEVEL);
        panel.setCollectionBehavior(NSWindowCollectionBehavior::CanJoinAllSpaces | NSWindowCollectionBehavior::FullScreenAuxiliary | NSWindowCollectionBehavior::Stationary);
        panel.setHidesOnDeactivate(false);
        panel.setBecomesKeyOnlyIfNeeded(true);
        panel.setIgnoresMouseEvents(true);
        panel.setBackgroundColor(Some(&NSColor::magentaColor()));
        let label = NSTextField::wrappingLabelWithString(&NSString::from_str(text), mtm);
        label.setFont(Some(&NSFont::boldSystemFontOfSize(15.0)));
        label.setFrame(NSRect { origin: NSPoint { x: 16.0, y: 8.0 }, size: NSSize { width: SIZE.width - 32.0, height: SIZE.height - 16.0 } });
        panel.contentView()?.addSubview(&label);
        panel.orderFrontRegardless();
        Some(Self { panel, label })
    }

    pub(super) fn say(&self, text: &str) {
        self.label.setStringValue(&NSString::from_str(text));
        self.panel.display();
    }
}

impl Drop for Pill {
    fn drop(&mut self) {
        self.panel.orderOut(None);
    }
}
