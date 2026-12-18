//! The pure parts of the macOS backend (key names, chords, text chunks, the version gate, pixel layouts and
//! frames), and a few smoke runs that need a desktop and the person's grants (ignored by default).

use objc2_core_graphics::CGEventFlags;

use super::{
    backend::{Backend, BackendError},
    macos::MacBackend,
    macos_apps, macos_ax,
    macos_capture::{self, Layout},
    macos_keys::{self as keys, Chord, Key, Piece},
    scale::Pt,
};

const GRANTS: &str = "needs Accessibility/Screen Recording grants";

fn chord(s: &str) -> Chord {
    keys::parse_chord(s).unwrap_or_else(|e| panic!("{s}: {e}"))
}

#[test]
fn flag_masks_are_the_systems() {
    assert_eq!(keys::SHIFT, CGEventFlags::MaskShift.0);
    assert_eq!(keys::CONTROL, CGEventFlags::MaskControl.0);
    assert_eq!(keys::OPTION, CGEventFlags::MaskAlternate.0);
    assert_eq!(keys::COMMAND, CGEventFlags::MaskCommand.0);
    assert_eq!(keys::FUNCTION, CGEventFlags::MaskSecondaryFn.0);
}

#[test]
fn modifiers_have_many_names() {
    for n in ["cmd", "Command", "META", "super"] {
        assert_eq!(keys::modifier(n), Some((keys::COMMAND, 55)), "{n}");
    }
    for n in ["alt", "Option", "opt"] {
        assert_eq!(keys::modifier(n), Some((keys::OPTION, 58)), "{n}");
    }
    assert_eq!(keys::modifier("ctrl"), Some((keys::CONTROL, 59)));
    assert_eq!(keys::modifier("Control"), Some((keys::CONTROL, 59)));
    assert_eq!(keys::modifier("fn"), Some((keys::FUNCTION, 63)));
    assert_eq!(keys::modifier("hyper"), None);
    let all = ["shift", "cmd", "alt", "ctrl", "fn"].map(str::to_owned);
    assert_eq!(keys::parse_modifiers(&all).ok(), Some(keys::SHIFT | keys::COMMAND | keys::OPTION | keys::CONTROL | keys::FUNCTION));
    assert_eq!(keys::parse_modifiers(&[]).ok(), Some(0));
    assert!(matches!(keys::parse_modifiers(&["bogus".to_owned()]), Err(BackendError::NotFound(m)) if m.contains("bogus")));
}

#[test]
fn named_keys_map_to_virtual_codes() {
    let cases = [("Return", 36), ("enter", 36), ("Tab", 48), ("space", 49), ("Delete", 51), ("Backspace", 51), ("Escape", 53), ("esc", 53), ("ForwardDelete", 117), ("forward_delete", 117), ("Home", 115), ("End", 119), ("PageUp", 116), ("Page Down", 121), ("Left", 123), ("RightArrow", 124), ("arrow-down", 125), ("Up", 126)];
    for (name, code) in cases {
        assert_eq!(keys::named_key(name), Some(code), "{name}");
    }
    let f = [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111];
    for (i, code) in f.iter().enumerate() {
        assert_eq!(keys::named_key(&format!("F{}", i + 1)), Some(*code), "F{}", i + 1);
    }
    assert_eq!(keys::named_key("f21"), None);
    assert_eq!(keys::named_key("f0"), None);
    assert_eq!(keys::named_key("florp"), None);
}

#[test]
fn characters_map_to_codes_and_shift() {
    assert_eq!(keys::char_key('a'), Some((0, false)));
    assert_eq!(keys::char_key('A'), Some((0, true)));
    assert_eq!(keys::char_key('4'), Some((21, false)));
    assert_eq!(keys::char_key('0'), Some((29, false)));
    assert_eq!(keys::char_key('+'), Some((24, true)));
    assert_eq!(keys::char_key('-'), Some((27, false)));
    assert_eq!(keys::char_key('\u{e9}'), None);
}

#[test]
fn chords_parse() {
    assert_eq!(chord("cmd+shift+4"), Chord { flags: keys::COMMAND | keys::SHIFT, key: Key::Code(21) });
    assert_eq!(chord("ctrl+a"), Chord { flags: keys::CONTROL, key: Key::Code(0) });
    assert_eq!(chord("cmd+4"), Chord { flags: keys::COMMAND, key: Key::Code(21) });
    assert_eq!(chord("Return"), Chord { flags: 0, key: Key::Code(36) });
    assert_eq!(chord("alt+F4"), Chord { flags: keys::OPTION, key: Key::Code(118) });
    assert_eq!(chord(" cmd + shift + 4 "), chord("cmd+shift+4"), "spaces around the parts are ignored");
}

#[test]
fn chord_edge_cases() {
    assert_eq!(chord("A"), Chord { flags: 0, key: Key::Char('A') }, "a plain character is typed as Unicode, so any layout gets what was asked");
    assert_eq!(chord("a"), Chord { flags: 0, key: Key::Char('a') });
    assert_eq!(chord("shift+a"), Chord { flags: keys::SHIFT, key: Key::Char('a') });
    assert_eq!(chord("cmd+A"), Chord { flags: keys::COMMAND | keys::SHIFT, key: Key::Code(0) }, "a shortcut uses the key code, an upper-case letter adds shift");
    assert_eq!(chord("shift"), Chord { flags: keys::SHIFT, key: Key::Code(56) }, "a lone modifier presses its own key");
    assert_eq!(chord("cmd+shift"), Chord { flags: keys::COMMAND | keys::SHIFT, key: Key::Code(56) });
    assert_eq!(chord("cmd++"), Chord { flags: keys::COMMAND | keys::SHIFT, key: Key::Code(24) }, "the plus key");
    assert_eq!(chord("+"), Chord { flags: 0, key: Key::Char('+') });
    assert_eq!(chord("\u{e9}"), Chord { flags: 0, key: Key::Char('\u{e9}') }, "no code: typed as Unicode");
    assert_eq!(chord("cmd+\u{e9}"), Chord { flags: keys::COMMAND, key: Key::Char('\u{e9}') });
}

#[test]
fn chord_errors_say_what_is_wrong() {
    for bad in ["", "   ", "cmd+", "hyper+a", "cmd+nonsense", "cmd++a", "a++"] {
        let err = keys::parse_chord(bad).expect_err(bad);
        assert!(matches!(err, BackendError::NotFound(_)), "{bad:?} gave {err:?}");
    }
    assert!(matches!(keys::parse_chord("hyper+a"), Err(BackendError::NotFound(m)) if m.contains("hyper")));
    assert!(matches!(keys::parse_chord("cmd+nonsense"), Err(BackendError::NotFound(m)) if m.contains("nonsense")));
}

fn units(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

#[test]
fn text_is_cut_into_safe_pieces() {
    assert_eq!(keys::pieces("hello"), vec![Piece::Units(units("hello"))]);
    assert_eq!(keys::pieces("a\nb"), vec![Piece::Units(units("a")), Piece::Return, Piece::Units(units("b"))]);
    assert_eq!(keys::pieces("a\r\nb"), vec![Piece::Units(units("a")), Piece::Return, Piece::Units(units("b"))], "CRLF is one line break");
    assert_eq!(keys::pieces("\t"), vec![Piece::Tab]);
    assert_eq!(keys::pieces(""), Vec::<Piece>::new());
    let long = "x".repeat(45);
    let got = keys::pieces(&long);
    assert_eq!(got.len(), 3);
    assert!(got.iter().all(|p| matches!(p, Piece::Units(u) if u.len() <= keys::CHUNK_UNITS)));
}

#[test]
fn a_character_is_never_split_across_chunks() {
    let text = "\u{1F600}".repeat(11);
    let got = keys::pieces(&text);
    assert_eq!(got.len(), 2, "22 units: ten emoji (20 units), then one");
    for p in &got {
        let Piece::Units(u) = p else { panic!("only text expected") };
        assert!(String::from_utf16(u).is_ok(), "each chunk decodes on its own");
        assert!(u.len() <= keys::CHUNK_UNITS);
    }
    assert_eq!(got.iter().map(|p| if let Piece::Units(u) = p { u.len() } else { 0 }).sum::<usize>(), 22);
}

#[test]
fn menu_titles_match_loosely() {
    assert!(keys::same_title("Save", "save"));
    assert!(keys::same_title("Save\u{2026}", "Save"));
    assert!(keys::same_title("Save...", "Save\u{2026}"));
    assert!(keys::same_title(" Open ", "Open"));
    assert!(!keys::same_title("Save As", "Save"));
}

#[test]
fn older_macs_get_a_plain_sentence() {
    for old in [11, 12, 13] {
        let err = macos_capture::capture_gate(old).expect_err("too old");
        assert_eq!(err, BackendError::Unsupported(macos_capture::NEEDS_14.to_owned()));
    }
    assert!(macos_capture::NEEDS_14.contains("macOS 14"));
    for new in [14, 15, 26, 27] {
        assert!(macos_capture::capture_gate(new).is_ok(), "{new}");
    }
}

#[test]
fn pixel_layouts() {
    let rgba = |r, g, b, a| Layout { r, g, b, a };
    assert_eq!(macos_capture::layout(0x2002), Some(rgba(2, 1, 0, Some(3))), "BGRA, premultiplied first, 32-bit little endian: what ScreenCaptureKit returns");
    assert_eq!(macos_capture::layout(0x2006), Some(rgba(2, 1, 0, None)), "BGRX");
    assert_eq!(macos_capture::layout(0x2001), Some(rgba(3, 2, 1, Some(0))), "ABGR");
    assert_eq!(macos_capture::layout(0x0001), Some(rgba(0, 1, 2, Some(3))), "RGBA");
    assert_eq!(macos_capture::layout(0x4002), Some(rgba(1, 2, 3, Some(0))), "ARGB, 32-bit big endian");
    assert_eq!(macos_capture::layout(0x2000), None, "no alpha info: not a layout we read");
    assert_eq!(macos_capture::layout(0x1002), None, "16-bit little endian");
}

#[test]
fn only_the_secure_subrole_is_a_password() {
    assert!(macos_ax::is_password(Some("AXSecureTextField")));
    assert!(!macos_ax::is_password(Some("AXSearchField")));
    assert!(!macos_ax::is_password(Some("AXTextField")));
    assert!(!macos_ax::is_password(None));
}

#[test]
#[allow(clippy::float_cmp, reason = "whole numbers copied, not computed")]
fn frames_come_from_position_and_size() {
    assert_eq!(macos_ax::frame_from((10.0, 20.0), (300.0, 40.0)), [10.0, 20.0, 300.0, 40.0]);
    assert_eq!(macos_ax::frame_from((-1440.0, 0.0), (1440.0, 900.0)), [-1440.0, 0.0, 1440.0, 900.0], "a display to the left has a negative x");
    assert_eq!(macos_ax::frame_from((5.0, 5.0), (-3.0, 7.0)), [5.0, 5.0, 0.0, 7.0], "a negative size is zero");
    assert_eq!(macos_ax::center([100.0, 100.0, 600.0, 400.0]), Pt { x: 400.0, y: 300.0 });
}

#[test]
fn a_window_is_matched_by_frame_within_a_couple_of_points() {
    let w = [100.0, 100.0, 600.0, 400.0];
    assert!(macos_ax::frames_match(w, [100.0, 100.0, 600.0, 400.0]));
    assert!(macos_ax::frames_match(w, [101.0, 99.5, 602.0, 398.0]));
    assert!(!macos_ax::frames_match(w, [100.0, 100.0, 640.0, 400.0]));
    assert!(!macos_ax::frames_match(w, [130.0, 100.0, 600.0, 400.0]));
}

#[test]
fn ids_of_this_process_are_ours() {
    let me = std::process::id();
    assert!(macos_apps::list_apps().iter().all(|a| a.pid != me || a.is_self), "an app with our pid is Kun itself");
}

#[test]
#[ignore = "needs Accessibility/Screen Recording grants"]
fn smoke_apps_permissions_and_pointer() {
    let b = MacBackend::default();
    assert!(b.list_apps().expect("apps").iter().any(|a| a.id == "com.apple.finder"), "{GRANTS}");
    assert_eq!(b.resolve_app("Finder").expect("Finder").id, "com.apple.finder");
    assert!(b.resolve_app("no such app anywhere 9f3").is_err());
    assert_eq!(b.permissions().accessibility, macos_ax::trusted());
    assert!(b.list_windows("com.apple.finder").is_ok());
    let _ = b.secure_input_active();
    let _ = b.pointer_position().expect("pointer");
}

#[test]
#[ignore = "needs Accessibility/Screen Recording grants"]
fn smoke_displays() {
    let displays = MacBackend::default().displays().expect("a desktop session with a screen on");
    assert!(displays.iter().any(|d| d.primary), "{GRANTS}");
}

#[test]
#[ignore = "needs Accessibility/Screen Recording grants"]
fn smoke_capture_and_windows() {
    let b = MacBackend::default();
    let d = b.displays().expect("displays").into_iter().find(|d| d.primary).expect("a main display");
    let shot = b.capture_display(d.id, &[]).expect("capture the main display (Screen Recording on)");
    assert!(shot.image.width() > 0 && shot.image.height() > 0);
    let wins = b.list_windows("com.apple.finder").expect("windows");
    if let Some(w) = wins.first() {
        let (_, info) = b.capture_window(w.id).expect("capture a window");
        assert_eq!(info.id, w.id);
        let _ = b.ax_tree(w.id);
    }
}

#[test]
#[ignore = "needs Accessibility/Screen Recording grants"]
fn smoke_clipboard_round_trip() {
    let b = MacBackend::default();
    let before = b.clipboard_read().unwrap_or_default();
    b.clipboard_write("kun computer test").expect("write");
    assert_eq!(b.clipboard_read().expect("read"), "kun computer test");
    b.clipboard_write(&before).expect("restore");
}

/// The running apps read twice: attribute by attribute, as it was until 2026-12-18, and in batches. Prints only counts
/// and times, never what is in an app. Works on a locked screen too.
#[test]
#[ignore = "needs Accessibility/Screen Recording grants"]
fn a_batched_tree_is_the_same_and_quicker() {
    use super::macos_ax_read::walk;
    use macos_ax::{app_element, child_count, text_of};
    let mut compared = 0;
    for app in MacBackend::default().list_apps().expect("apps").into_iter().take(8) {
        let root = app_element(i32::try_from(app.pid).expect("a pid"));
        let _ = walk(&root);
        let at = std::time::Instant::now();
        let (new, handles) = walk(&root);
        let (batched, at) = (at.elapsed(), std::time::Instant::now());
        let mut other = 0;
        for (n, h) in new.iter().zip(&handles) {
            let el = &h.0;
            let sub = text_of(el, "AXSubrole");
            let value = || if macos_ax::is_password(sub.as_deref()) { None } else { text_of(el, "AXValue") };
            let title: String = text_of(el, "AXTitle").or_else(|| text_of(el, "AXDescription")).or_else(value).unwrap_or_default().chars().take(120).collect();
            let frame = macos_ax::frame_of(el);
            let _ = (macos_ax::actions_of(el), child_count(el));
            other += usize::from(n.role != text_of(el, "AXRole").unwrap_or_default() || n.subrole != sub || n.title != title || !macos_ax::frames_match(n.frame, frame));
        }
        println!("{} items, batched {batched:?}, one by one {:?}, {other} differ", new.len(), at.elapsed());
        assert!(other * 20 <= new.len(), "an app may change between the two, but not this much");
        compared += usize::from(new.len() > 20);
    }
    assert!(compared > 0, "{GRANTS}");
}

/// Prints whether the screen is locked. Run it once locked and once not: no test can lock the screen.
#[test]
#[ignore = "its answer depends on the screen"]
fn the_lock_is_read() {
    println!("locked: {}", super::desk::locked());
}
