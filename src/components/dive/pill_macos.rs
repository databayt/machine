//! macOS: the pill. A panel that never becomes the active window, above other apps and over their full screens, on
//! every desktop. Its buttons answer only to a real click: an event Kun made itself is ignored.
#![allow(unsafe_code, reason = "AppKit calls that need it; each block says why it is sound")]
#![cfg_attr(not(all(target_os = "macos", feature = "voice")), allow(dead_code, reason = "only the talk key, on a Mac with voice, asks and listens so far"))]

use std::cell::{Cell, RefCell};

use objc2::{DefinedClass as _, MainThreadMarker, MainThreadOnly, define_class, msg_send, rc::Retained, runtime::AnyObject, sel};
use objc2_app_kit::{NSApplication, NSBackingStoreType, NSBox, NSBoxType, NSButton, NSColor, NSEventType, NSFont, NSPanel, NSScreen, NSSound, NSTextAlignment, NSTextField, NSTitlePosition, NSWindowCollectionBehavior, NSWindowStyleMask};
use objc2_core_graphics::{CGEvent, CGEventField};
use objc2_foundation::{NSObject, NSPoint, NSRect, NSSize, NSString};

use super::words::View;
use crate::computer::OWN_EVENT;

/// Above normal and full-screen windows (`NSStatusWindowLevel`).
const LEVEL: isize = 25;
const WIDTH: f64 = 540.0;
const PAD: f64 = 16.0;
const GAP: f64 = 8.0;
/// Below the menu bar and the notch.
const TOP: f64 = 12.0;

/// The colour behind the words. `Test` is the pure magenta `--dive-check` looks for in pictures.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Fill {
    Dark,
    Test,
}

type Press = Box<dyn Fn(bool)>;

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = Press]
    struct Target;

    impl Target {
        #[unsafe(method(yes:))]
        fn yes(&self, _sender: Option<&AnyObject>) {
            self.press(true);
        }

        #[unsafe(method(no:))]
        fn no(&self, _sender: Option<&AnyObject>) {
            self.press(false);
        }
    }
);

impl Target {
    fn new(mtm: MainThreadMarker, press: Press) -> Retained<Self> {
        let this = Self::alloc(mtm).set_ivars(press);
        // SAFETY: `init` of `NSObject`.
        unsafe { msg_send![super(this), init] }
    }

    fn press(&self, yes: bool) {
        if real_click(self.mtm()) {
            (self.ivars())(yes);
        }
    }
}

/// The click that pressed the button came from a person's mouse, not from Kun.
fn real_click(mtm: MainThreadMarker) -> bool {
    let Some(e) = NSApplication::sharedApplication(mtm).currentEvent() else { return false };
    let mouse = matches!(e.r#type(), NSEventType::LeftMouseUp | NSEventType::LeftMouseDown);
    let own = e.CGEvent().is_some_and(|cg| CGEvent::integer_value_field(Some(&cg), CGEventField::EventSourceUserData) == i64::from(OWN_EVENT));
    mouse && !own
}

pub(super) struct Pill {
    panel: Retained<NSPanel>,
    body: Retained<NSBox>,
    target: Retained<Target>,
    /// A question is on it, so its sound was played.
    asks: Cell<bool>,
    mtm: MainThreadMarker,
}

impl Pill {
    pub(super) fn new(mtm: MainThreadMarker, fill: Fill, press: Press) -> Self {
        let style = NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel;
        let frame = NSRect { origin: NSPoint { x: 0.0, y: 0.0 }, size: NSSize { width: WIDTH, height: 56.0 } };
        let panel = NSPanel::initWithContentRect_styleMask_backing_defer(NSPanel::alloc(mtm), frame, style, NSBackingStoreType::Buffered, false);
        panel.setLevel(LEVEL);
        panel.setCollectionBehavior(NSWindowCollectionBehavior::CanJoinAllSpaces | NSWindowCollectionBehavior::FullScreenAuxiliary | NSWindowCollectionBehavior::Stationary);
        panel.setHidesOnDeactivate(false);
        panel.setBecomesKeyOnlyIfNeeded(true);
        panel.setOpaque(false);
        panel.setHasShadow(true);
        panel.setBackgroundColor(Some(&NSColor::clearColor()));
        let body = NSBox::initWithFrame(NSBox::alloc(mtm), frame);
        body.setBoxType(NSBoxType::Custom);
        body.setTitlePosition(NSTitlePosition::NoTitle);
        body.setBorderWidth(0.0);
        body.setCornerRadius(18.0);
        body.setContentViewMargins(NSSize { width: 0.0, height: 0.0 });
        let colour = if fill == Fill::Test { NSColor::magentaColor() } else { NSColor::colorWithWhite_alpha(0.08, 0.94) };
        body.setFillColor(&colour);
        panel.setContentView(Some(&body));
        Self { panel, body, target: Target::new(mtm, press), asks: Cell::new(false), mtm }
    }

    /// Shows a view, or takes the pill away. Never takes the focus.
    pub(super) fn draw(&self, view: Option<&View>) {
        // A question waits 30 seconds and is then a no: the person may be looking elsewhere.
        let asks = view.is_some_and(|v| v.yes.is_some());
        if asks
            && !self.asks.replace(asks)
            && let Some(sound) = NSSound::soundNamed(&NSString::from_str("Glass"))
        {
            sound.play();
        }
        self.asks.set(asks);
        let Some(view) = view else {
            self.panel.orderOut(None);
            return;
        };
        let Some(inside) = self.body.contentView() else { return };
        for v in &inside.subviews() {
            v.removeFromSuperview();
        }
        let buttons: Vec<Retained<NSButton>> = [(view.no, sel!(no:)), (view.yes, sel!(yes:))]
            .into_iter()
            .filter_map(|(title, action)| {
                // SAFETY: the target answers this selector and lives as long as the pill.
                title.map(|t| unsafe { NSButton::buttonWithTitle_target_action(&NSString::from_str(t), Some(&self.target), Some(action), self.mtm) })
            })
            .collect();
        let widths: f64 = buttons.iter().map(|b| b.fittingSize().width + GAP).sum();
        let text_w = WIDTH - 2.0 * PAD - widths;
        let label = NSTextField::wrappingLabelWithString(&NSString::from_str(&view.text), self.mtm);
        label.setFont(Some(&NSFont::systemFontOfSize(14.0)));
        label.setTextColor(Some(&NSColor::whiteColor()));
        label.setAlignment(if view.rtl { NSTextAlignment::Right } else { NSTextAlignment::Left });
        label.setPreferredMaxLayoutWidth(text_w);
        label.setMaximumNumberOfLines(3);
        let text_h = label.fittingSize().height.min(64.0);
        let height = (text_h + 2.0 * PAD).max(52.0);
        // In Arabic the words are on the right and the buttons on the left.
        let text_x = if view.rtl { WIDTH - PAD - text_w } else { PAD };
        label.setFrame(NSRect { origin: NSPoint { x: text_x, y: (height - text_h) / 2.0 }, size: NSSize { width: text_w, height: text_h } });
        inside.addSubview(&label);
        let mut x = if view.rtl { PAD } else { WIDTH - PAD };
        for b in &buttons {
            let w = b.fittingSize().width;
            let left = if view.rtl { x } else { x - w };
            b.setFrame(NSRect { origin: NSPoint { x: left, y: (height - 28.0) / 2.0 }, size: NSSize { width: w, height: 28.0 } });
            inside.addSubview(b);
            x = if view.rtl { x + w + GAP } else { x - w - GAP };
        }
        self.panel.setIgnoresMouseEvents(buttons.is_empty());
        if let Some(screen) = NSScreen::mainScreen(self.mtm) {
            let top = screen.visibleFrame();
            let at = NSPoint { x: top.origin.x + (top.size.width - WIDTH) / 2.0, y: top.origin.y + top.size.height - TOP - height };
            self.panel.setFrame_display(NSRect { origin: at, size: NSSize { width: WIDTH, height } }, true);
        }
        self.panel.orderFrontRegardless();
    }
}

thread_local! {
    static PILL: RefCell<Option<Pill>> = const { RefCell::new(None) };
}

/// Draws on the app's pill, made the first time. Main thread only; elsewhere nothing happens.
pub(super) fn show(view: Option<&View>, press: impl FnOnce() -> Press) {
    let Some(mtm) = MainThreadMarker::new() else { return };
    PILL.with(|p| p.borrow_mut().get_or_insert_with(|| Pill::new(mtm, Fill::Dark, press())).draw(view));
}
