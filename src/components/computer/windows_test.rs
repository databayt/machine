//! Tests of the pure half of the Windows backend: key names, coordinates, masks and roles. They touch no Win32
//! type, so they run on every system.

use image::{Rgba, RgbaImage};

use super::{
    backend::BackendError,
    windows_geom::{Layer, PxRect, app_id, apply_masks, name_from_path, normalize, same_title, wheel_delta},
    windows_keys::{CHUNK_UNITS, Chord, Key, Piece, Stroke, VK_CONTROL, VK_LWIN, VK_MENU, VK_RETURN, VK_SHIFT, alnum_key, is_extended, modifier, named_key, parse_chord, parse_modifiers, pieces, press},
    windows_roles::{action_names, clip, role_name, title_or_value},
};

fn chord(s: &str) -> Chord {
    parse_chord(s).expect("a valid chord")
}

#[test]
fn modifiers_are_named_the_way_the_gate_names_them() {
    assert_eq!(modifier("cmd"), Some(VK_LWIN));
    assert_eq!(modifier("Super"), Some(VK_LWIN));
    assert_eq!(modifier("win"), Some(VK_LWIN));
    assert_eq!(modifier(" CTRL "), Some(VK_CONTROL));
    assert_eq!(modifier("option"), Some(VK_MENU));
    assert_eq!(modifier("shift"), Some(VK_SHIFT));
    assert_eq!(modifier("fn"), None);
}

#[test]
fn a_modifier_list_drops_repeats_and_rejects_strangers() {
    assert_eq!(parse_modifiers(&["ctrl".into(), "shift".into(), "control".into()]).expect("known"), vec![VK_CONTROL, VK_SHIFT]);
    assert!(matches!(parse_modifiers(&["hyper".into()]), Err(BackendError::NotFound(m)) if m.contains("hyper")));
}

#[test]
fn named_keys_map_to_virtual_keys() {
    assert_eq!(named_key("Return"), Some(VK_RETURN));
    assert_eq!(named_key("page_down"), Some(0x22));
    assert_eq!(named_key("Escape"), Some(0x1B));
    assert_eq!(named_key("F1"), Some(0x70));
    assert_eq!(named_key("f12"), Some(0x7B));
    assert_eq!(named_key("F24"), Some(0x87));
    assert_eq!(named_key("F25"), None);
    assert_eq!(named_key("nonsense"), None);
}

#[test]
fn letters_and_digits_are_their_ascii_virtual_keys() {
    assert_eq!(alnum_key('a'), Some((0x41, false)));
    assert_eq!(alnum_key('Z'), Some((0x5A, true)));
    assert_eq!(alnum_key('7'), Some((0x37, false)));
    assert_eq!(alnum_key(';'), None);
}

#[test]
fn a_shortcut_is_modifiers_then_the_key() {
    assert_eq!(chord("ctrl+a"), Chord { mods: vec![VK_CONTROL], key: Key::Vk(0x41) });
    assert_eq!(chord("ctrl+shift+4"), Chord { mods: vec![VK_CONTROL, VK_SHIFT], key: Key::Vk(0x34) });
    assert_eq!(chord("alt+F4"), Chord { mods: vec![VK_MENU], key: Key::Vk(0x73) });
    assert_eq!(chord("cmd+Tab").mods, vec![VK_LWIN]);
}

#[test]
fn an_upper_case_letter_in_a_shortcut_holds_shift() {
    assert_eq!(chord("ctrl+A"), Chord { mods: vec![VK_CONTROL, VK_SHIFT], key: Key::Vk(0x41) });
    assert_eq!(chord("ctrl+shift+A").mods, vec![VK_CONTROL, VK_SHIFT]);
}

#[test]
fn a_bare_character_is_typed_as_written() {
    assert_eq!(chord("a"), Chord { mods: vec![], key: Key::Char('a') });
    assert_eq!(chord("é").key, Key::Char('é'));
    assert_eq!(chord("Return").key, Key::Vk(VK_RETURN));
}

#[test]
fn punctuation_with_a_modifier_waits_for_the_layout() {
    assert_eq!(chord("ctrl+,"), Chord { mods: vec![VK_CONTROL], key: Key::Char(',') });
}

#[test]
fn the_plus_key_has_three_spellings() {
    assert_eq!(chord("+").key, Key::Char('+'));
    assert_eq!(chord("ctrl++"), Chord { mods: vec![VK_CONTROL], key: Key::Char('+') });
}

#[test]
fn a_modifier_alone_presses_that_key() {
    assert_eq!(chord("shift"), Chord { mods: vec![], key: Key::Vk(VK_SHIFT) });
    assert_eq!(chord("ctrl+alt"), Chord { mods: vec![VK_CONTROL], key: Key::Vk(VK_MENU) });
}

#[test]
fn bad_chords_are_bad_arguments() {
    assert!(matches!(parse_chord(""), Err(BackendError::NotFound(_))));
    assert!(matches!(parse_chord("ctrl+nonsense"), Err(BackendError::NotFound(m)) if m.contains("nonsense")));
    assert!(matches!(parse_chord("hyper+a"), Err(BackendError::NotFound(_))));
}

#[test]
fn a_press_releases_in_the_reverse_order() {
    let s = press(&chord("ctrl+shift+a"));
    let want = [(Key::Vk(VK_CONTROL), true), (Key::Vk(VK_SHIFT), true), (Key::Vk(0x41), true), (Key::Vk(0x41), false), (Key::Vk(VK_SHIFT), false), (Key::Vk(VK_CONTROL), false)];
    assert_eq!(s, want.iter().map(|(key, down)| Stroke { key: *key, down: *down }).collect::<Vec<_>>());
}

#[test]
fn navigation_keys_are_extended() {
    assert!(is_extended(0x25));
    assert!(is_extended(0x2E));
    assert!(is_extended(VK_LWIN));
    assert!(!is_extended(0x41));
    assert!(!is_extended(VK_RETURN));
}

#[test]
fn text_becomes_runs_and_keys() {
    assert_eq!(pieces("hi\r\nyo\tz"), vec![Piece::Units("hi".encode_utf16().collect()), Piece::Return, Piece::Units("yo".encode_utf16().collect()), Piece::Tab, Piece::Units(vec![u16::from(b'z')])]);
    assert_eq!(pieces("").len(), 0);
}

#[test]
fn long_text_is_cut_into_runs_without_splitting_a_pair() {
    let text = "😀".repeat(CHUNK_UNITS);
    let runs = pieces(&text);
    assert!(runs.len() > 1);
    for r in &runs {
        let Piece::Units(u) = r else { panic!("only text expected") };
        assert!(u.len() <= CHUNK_UNITS);
        assert_eq!(u.len() % 2, 0, "a surrogate pair was cut in two");
    }
    assert_eq!(runs.iter().map(|r| if let Piece::Units(u) = r { u.len() } else { 0 }).sum::<usize>(), CHUNK_UNITS * 2);
}

#[test]
fn absolute_coordinates_span_the_virtual_desktop() {
    let one = PxRect::new(0, 0, 1920, 1080);
    assert_eq!(normalize((0, 0), one), (0, 0));
    assert_eq!(normalize((1919, 1079), one), (65535, 65535));
    let (x, y) = normalize((960, 540), one);
    assert!((32_700..=32_900).contains(&x) && (32_700..=32_900).contains(&y));
}

#[test]
fn a_desktop_with_a_monitor_on_the_left_has_a_negative_origin() {
    let two = PxRect::new(-1920, 0, 3840, 1080);
    assert_eq!(normalize((-1920, 0), two).0, 0);
    assert_eq!(normalize((1919, 0), two).0, 65535);
    let (mid, _) = normalize((0, 0), two);
    assert!((32_700..=32_900).contains(&mid));
}

#[test]
fn a_point_off_the_desktop_is_pulled_onto_it() {
    let one = PxRect::new(0, 0, 1000, 500);
    assert_eq!(normalize((-50, 9999), one), (0, 65535));
}

#[test]
fn a_one_pixel_desktop_does_not_divide_by_zero() {
    assert_eq!(normalize((5, 5), PxRect::new(0, 0, 1, 1)), (0, 0));
}

#[test]
fn rectangles_intersect() {
    let a = PxRect::new(0, 0, 10, 10);
    assert_eq!(a.intersect(&PxRect::new(5, 5, 10, 10)), Some(PxRect { l: 5, t: 5, r: 10, b: 10 }));
    assert_eq!(a.intersect(&PxRect::new(10, 0, 5, 5)), None, "touching edges share no pixel");
    assert!(a.frame().iter().zip([0.0, 0.0, 10.0, 10.0]).all(|(x, y)| (x - y).abs() < 1e-9));
}

fn solid(w: u32, h: u32, c: [u8; 4]) -> RgbaImage {
    RgbaImage::from_pixel(w, h, Rgba(c))
}

#[test]
fn a_hidden_window_is_painted_black_and_the_rest_is_left_alone() {
    let mut img = solid(10, 10, [200, 100, 50, 255]);
    apply_masks(&mut img, (0, 0), &[Layer { rect: PxRect::new(2, 2, 4, 4), hidden: true }]);
    assert_eq!(img.get_pixel(3, 3).0, [0, 0, 0, 255]);
    assert_eq!(img.get_pixel(1, 1).0, [200, 100, 50, 255]);
    assert_eq!(img.get_pixel(6, 6).0, [200, 100, 50, 255], "the rectangle ends before pixel 6");
}

#[test]
fn a_granted_window_in_front_shows_through_a_hidden_one_behind() {
    let mut img = solid(10, 10, [9, 9, 9, 255]);
    apply_masks(&mut img, (0, 0), &[Layer { rect: PxRect::new(0, 0, 10, 10), hidden: true }, Layer { rect: PxRect::new(4, 4, 2, 2), hidden: false }]);
    assert_eq!(img.get_pixel(0, 0).0, [0, 0, 0, 255]);
    assert_eq!(img.get_pixel(4, 4).0, [9, 9, 9, 255], "the granted window keeps its pixels");
}

#[test]
fn a_hidden_window_in_front_of_a_granted_one_hides_it() {
    let mut img = solid(10, 10, [9, 9, 9, 255]);
    apply_masks(&mut img, (0, 0), &[Layer { rect: PxRect::new(0, 0, 10, 10), hidden: false }, Layer { rect: PxRect::new(4, 4, 2, 2), hidden: true }]);
    assert_eq!(img.get_pixel(4, 4).0, [0, 0, 0, 255]);
    assert_eq!(img.get_pixel(0, 0).0, [9, 9, 9, 255]);
}

#[test]
fn masks_follow_the_capture_origin_and_are_clipped_to_it() {
    let mut img = solid(4, 4, [1, 2, 3, 255]);
    // A capture of the monitor that starts at (-100, 50); the window sticks out of it on the left.
    apply_masks(&mut img, (-100, 50), &[Layer { rect: PxRect::new(-120, 50, 22, 2), hidden: true }]);
    assert_eq!(img.get_pixel(0, 0).0, [0, 0, 0, 255]);
    assert_eq!(img.get_pixel(1, 1).0, [0, 0, 0, 255]);
    assert_eq!(img.get_pixel(2, 0).0, [1, 2, 3, 255]);
    assert_eq!(img.get_pixel(0, 2).0, [1, 2, 3, 255]);
}

#[test]
fn nothing_hidden_means_nothing_touched() {
    let mut img = solid(3, 3, [5, 5, 5, 255]);
    apply_masks(&mut img, (0, 0), &[Layer { rect: PxRect::new(0, 0, 3, 3), hidden: false }]);
    assert!(img.pixels().all(|p| p.0 == [5, 5, 5, 255]));
}

#[test]
fn the_wheel_scrolls_down_with_a_negative_delta() {
    assert_eq!(wheel_delta(3, true), -360);
    assert_eq!(wheel_delta(-1, true), 120);
    assert_eq!(wheel_delta(2, false), 240);
    assert_eq!(wheel_delta(100_000, true), -120_000);
}

#[test]
fn an_app_id_is_its_lower_case_forward_slash_path() {
    assert_eq!(app_id(r"C:\Windows\System32\Notepad.exe"), "c:/windows/system32/notepad.exe");
    assert_eq!(app_id("  C:/X/Y.EXE "), "c:/x/y.exe");
}

#[test]
fn a_name_falls_back_to_the_file_name() {
    assert_eq!(name_from_path(r"C:\Windows\notepad.exe"), "Notepad");
    assert_eq!(name_from_path("c:/x/calc"), "Calc");
    assert_eq!(name_from_path(""), "");
}

#[test]
fn titles_ignore_accelerators_ellipses_and_case() {
    assert!(same_title("&Save As...", "save as"));
    assert!(same_title("Save\u{2026}", "SAVE"));
    assert!(!same_title("Save", "Save As"));
}

#[test]
fn control_types_have_plain_role_names() {
    assert_eq!(role_name(50000), "button");
    assert_eq!(role_name(50004), "text field");
    assert_eq!(role_name(50011), "menu item");
    assert_eq!(role_name(50010), "menu bar");
    assert_eq!(role_name(1), "element");
    assert_eq!(role_name(50025), "element", "a custom control has no better name");
}

#[test]
fn actions_come_from_the_patterns() {
    assert_eq!(action_names(true, false, true, false, true, false), vec!["Invoke", "Select", "SetValue"]);
    assert_eq!(action_names(false, false, false, false, false, false).len(), 0);
}

#[test]
fn a_password_title_never_falls_back_to_its_value() {
    assert_eq!(title_or_value("", "secret", true), "");
    assert_eq!(title_or_value("Password", "secret", true), "Password");
    assert_eq!(title_or_value("", "hello", false), "hello");
    assert_eq!(clip(&"x".repeat(500)).len(), 120);
}
