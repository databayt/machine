//! Tests of the pure half of the Linux backend: the session, key names, `.desktop` parsing and masks. They
//! touch no X11 or D-Bus type, so they run on every system.

use std::path::PathBuf;

use super::{
    backend::BackendError,
    linux_desktop::{Entry, data_dirs, id_from_exe, name_from_program, parse, program_of, same_name},
    linux_keys::{Chord, Piece, Stroke, XK_ALT_L, XK_CONTROL_L, XK_RETURN, XK_SHIFT_L, XK_SUPER_L, char_keysym, find_key, modifier, named_key, parse_chord, parse_modifiers, pieces, press, spare_key, state_of, wheel_buttons},
    linux_mask::{Stacked, layers},
    linux_pixels::{Format, stride, to_rgba},
    linux_roles::{click_action, clip, is_virtual, match_window, role_word, virtual_id},
    linux_session::{Session, detect},
    windows_geom::PxRect,
};

fn env<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
    move |k| pairs.iter().find(|(n, _)| *n == k).map(|(_, v)| (*v).to_owned())
}

#[test]
fn the_session_comes_from_xdg_session_type() {
    assert_eq!(detect(env(&[("XDG_SESSION_TYPE", "x11"), ("DISPLAY", ":0")])), Session::X11);
    assert_eq!(detect(env(&[("XDG_SESSION_TYPE", "wayland"), ("WAYLAND_DISPLAY", "wayland-0")])), Session::Wayland);
    assert_eq!(detect(env(&[("XDG_SESSION_TYPE", "Wayland")])), Session::Wayland);
}

#[test]
fn xwayland_is_still_wayland() {
    assert_eq!(detect(env(&[("XDG_SESSION_TYPE", "wayland"), ("DISPLAY", ":0"), ("WAYLAND_DISPLAY", "wayland-0")])), Session::Wayland);
    assert_eq!(detect(env(&[("DISPLAY", ":0"), ("WAYLAND_DISPLAY", "wayland-0")])), Session::Wayland);
}

#[test]
fn the_display_variables_decide_when_the_session_type_is_silent() {
    assert_eq!(detect(env(&[("DISPLAY", ":1")])), Session::X11);
    assert_eq!(detect(env(&[("XDG_SESSION_TYPE", "tty")])), Session::None);
    assert_eq!(detect(env(&[("DISPLAY", "  ")])), Session::None);
    assert_eq!(detect(env(&[])), Session::None);
}

#[test]
fn an_x11_session_type_without_a_display_is_not_x11() {
    assert_eq!(detect(env(&[("XDG_SESSION_TYPE", "x11")])), Session::None);
}

#[test]
fn modifiers_are_named_the_way_the_gate_names_them() {
    assert_eq!(modifier("cmd"), Some(XK_SUPER_L));
    assert_eq!(modifier("Win"), Some(XK_SUPER_L));
    assert_eq!(modifier("ctrl"), Some(XK_CONTROL_L));
    assert_eq!(modifier("option"), Some(XK_ALT_L));
    assert_eq!(modifier("shift"), Some(XK_SHIFT_L));
    assert_eq!(modifier("fn"), None);
    assert_eq!(parse_modifiers(&["ctrl".into(), "control".into()]).expect("known"), vec![XK_CONTROL_L]);
}

#[test]
fn named_keys_are_keysyms() {
    assert_eq!(named_key("Return"), Some(XK_RETURN));
    assert_eq!(named_key("Page_Up"), Some(0xff55));
    assert_eq!(named_key("f1"), Some(0xffbe));
    assert_eq!(named_key("F12"), Some(0xffc9));
    assert_eq!(named_key("zzz"), None);
}

#[test]
fn characters_are_their_own_keysyms_or_unicode() {
    assert_eq!(char_keysym('a'), 0x61);
    assert_eq!(char_keysym(' '), 0x20);
    assert_eq!(char_keysym('é'), 0xe9);
    assert_eq!(char_keysym('ع'), 0x0100_0000 + 0x639);
    assert_eq!(char_keysym('😀'), 0x0100_0000 + 0x1F600);
}

#[test]
fn chords_parse_like_the_other_systems() {
    assert_eq!(parse_chord("ctrl+shift+4").expect("chord"), Chord { mods: vec![XK_CONTROL_L, XK_SHIFT_L], key: 0x34 });
    assert_eq!(parse_chord("alt+F4").expect("chord"), Chord { mods: vec![XK_ALT_L], key: 0xffc1 });
    assert_eq!(parse_chord("ctrl++").expect("chord").key, 0x2b);
    assert_eq!(parse_chord("Return").expect("chord"), Chord { mods: vec![], key: XK_RETURN });
    assert_eq!(parse_chord("ctrl+A").expect("chord"), Chord { mods: vec![XK_CONTROL_L, XK_SHIFT_L], key: 0x61 });
    assert!(matches!(parse_chord("ctrl+nonsense"), Err(BackendError::NotFound(_))));
    assert!(matches!(parse_chord(" "), Err(BackendError::NotFound(_))));
}

#[test]
fn a_press_releases_in_the_reverse_order() {
    let s = press(&parse_chord("ctrl+a").expect("chord"));
    assert_eq!(s, vec![Stroke { keysym: XK_CONTROL_L, down: true }, Stroke { keysym: 0x61, down: true }, Stroke { keysym: 0x61, down: false }, Stroke { keysym: XK_CONTROL_L, down: false }]);
}

#[test]
fn text_becomes_keysyms_and_keys() {
    assert_eq!(pieces("a\r\nb\tc"), vec![Piece::Sym(0x61), Piece::Return, Piece::Sym(0x62), Piece::Tab, Piece::Sym(0x63)]);
    assert_eq!(pieces("").len(), 0);
}

#[test]
fn a_keysym_is_found_on_the_plain_or_the_shifted_column() {
    // Two keycodes from 8: 8 -> (a, A), 9 -> (b, B); two columns each.
    let table = [0x61, 0x41, 0x62, 0x42];
    assert_eq!(find_key(&table, 2, 8, 0x61), Some((8, false)));
    assert_eq!(find_key(&table, 2, 8, 0x42), Some((9, true)));
    assert_eq!(find_key(&table, 2, 8, 0x63), None);
    assert_eq!(find_key(&table, 0, 8, 0x61), None);
}

#[test]
fn a_plain_key_beats_a_shifted_one() {
    let table = [0x41, 0x61, 0x61, 0x41];
    assert_eq!(find_key(&table, 2, 8, 0x61), Some((9, false)));
}

#[test]
fn the_last_empty_keycode_is_borrowed_for_a_missing_character() {
    let table = [0x61, 0x41, 0, 0, 0, 0];
    assert_eq!(spare_key(&table, 2, 8), Some(10));
    assert_eq!(spare_key(&[0x61, 0x41], 2, 8), None);
}

const GEDIT: &str = "[Desktop Entry]\nType=Application\nName=Text Editor\nName[ar]=محرر النصوص\nName[de_DE]=Texteditor\nExec=env GDK_BACKEND=x11 /usr/bin/gedit --new-window %U\nIcon=gedit\n[Desktop Action new]\nName=New\nExec=other\n";

#[test]
fn a_desktop_entry_gives_its_id_name_and_program() {
    assert_eq!(parse("org.gnome.gedit.desktop", GEDIT, "C"), Some(Entry { id: "org.gnome.gedit".into(), name: "Text Editor".into(), program: "gedit".into(), no_display: false }));
}

#[test]
fn a_desktop_entry_is_named_in_the_locale() {
    assert_eq!(parse("g", GEDIT, "ar_SA.UTF-8").expect("entry").name, "محرر النصوص");
    assert_eq!(parse("g", GEDIT, "de_DE.UTF-8").expect("entry").name, "Texteditor");
    assert_eq!(parse("g", GEDIT, "de_AT").expect("entry").name, "Text Editor", "no Name[de_AT] and no Name[de]");
}

#[test]
fn hidden_links_and_nameless_entries_are_not_apps() {
    assert_eq!(parse("a", "[Desktop Entry]\nType=Link\nName=X\nExec=x\n", "C"), None);
    assert_eq!(parse("a", "[Desktop Entry]\nType=Application\nName=X\nExec=x\nHidden=true\n", "C"), None);
    assert_eq!(parse("a", "[Desktop Entry]\nType=Application\nExec=x\n", "C"), None);
    assert_eq!(parse("a", "[Desktop Entry]\nType=Application\nName=X\n", "C"), None);
    assert!(parse("a", "[Desktop Entry]\nName=X\nExec=x\nNoDisplay=true\n", "C").expect("entry").no_display);
}

#[test]
fn the_program_is_the_first_real_word_of_exec() {
    assert_eq!(program_of("/usr/bin/gedit --new-window %U"), "gedit");
    assert_eq!(program_of("env A=1 B=2 firefox %u"), "firefox");
    assert_eq!(program_of("\"/opt/My App/run\" -x"), "run");
    assert_eq!(program_of(""), "");
}

#[test]
fn desktop_folders_follow_the_xdg_variables() {
    let d = data_dirs(Some("/home/a"), None, None);
    assert_eq!(d, vec![PathBuf::from("/home/a/.local/share/applications"), PathBuf::from("/usr/local/share/applications"), PathBuf::from("/usr/share/applications")]);
    let d = data_dirs(Some("/home/a"), Some("/x/data"), Some("/opt/share:/usr/share"));
    assert_eq!(d, vec![PathBuf::from("/x/data/applications"), PathBuf::from("/opt/share/applications"), PathBuf::from("/usr/share/applications")]);
}

#[test]
fn an_id_and_a_name_come_from_the_executable() {
    assert_eq!(id_from_exe("/usr/bin/gnome-calculator"), "gnome-calculator");
    assert_eq!(id_from_exe("/opt/app/run (deleted)"), "run");
    assert_eq!(name_from_program("gnome-calculator"), "Gnome calculator");
    assert_eq!(name_from_program(""), "");
    assert!(same_name(" Firefox ", "firefox"));
}

#[test]
fn a_capture_hides_the_windows_of_left_out_apps_bottom_to_top() {
    let stack = [
        Stacked { app: "a".into(), rect: PxRect::new(0, 0, 10, 10), mapped: true },
        Stacked { app: "b".into(), rect: PxRect::new(5, 5, 10, 10), mapped: true },
        Stacked { app: "b".into(), rect: PxRect::new(0, 0, 1, 1), mapped: false },
    ];
    let l = layers(&stack, &["b".to_owned()]);
    assert_eq!(l.len(), 2, "an unmapped window is not drawn");
    assert!(!l[0].hidden && l[1].hidden);
    assert!(layers(&stack, &[]).iter().all(|l| !l.hidden));
}

const BGRX: Format = Format { bits: 32, red: 0x00ff_0000, green: 0x0000_ff00, blue: 0x0000_00ff, msb_first: false };

#[test]
fn a_little_endian_32_bit_screen_is_bgrx_in_memory() {
    // Pixel 0 is red, pixel 1 is blue: bytes are B G R X.
    let data = [0, 0, 255, 0, 255, 0, 0, 0];
    let img = to_rgba(&data, 2, 1, &BGRX).expect("a picture");
    assert_eq!(img.get_pixel(0, 0).0, [255, 0, 0, 255]);
    assert_eq!(img.get_pixel(1, 0).0, [0, 0, 255, 255]);
}

#[test]
fn a_big_endian_screen_reads_the_other_way() {
    let f = Format { msb_first: true, ..BGRX };
    let data = [0, 255, 0, 0];
    assert_eq!(to_rgba(&data, 1, 1, &f).expect("a picture").get_pixel(0, 0).0, [255, 0, 0, 255]);
}

#[test]
fn a_24_bit_screen_pads_each_row_to_four_bytes() {
    assert_eq!(stride(1, 24), 4);
    assert_eq!(stride(3, 24), 12);
    assert_eq!(stride(2, 32), 8);
    let f = Format { bits: 24, ..BGRX };
    // Two rows of one pixel: each row is B G R then one pad byte.
    let data = [0, 255, 0, 9, 255, 0, 0, 9];
    let img = to_rgba(&data, 1, 2, &f).expect("a picture");
    assert_eq!(img.get_pixel(0, 0).0, [0, 255, 0, 255]);
    assert_eq!(img.get_pixel(0, 1).0, [0, 0, 255, 255]);
}

#[test]
fn a_16_bit_screen_is_scaled_to_eight_bits() {
    let f = Format { bits: 16, red: 0xf800, green: 0x07e0, blue: 0x001f, msb_first: false };
    let w = 0xffff_u16.to_le_bytes();
    let white = [w[0], w[1], 0, 0]; // a row is padded to 32 bits
    let img = to_rgba(&white, 1, 1, &f).expect("a picture");
    assert_eq!(img.get_pixel(0, 0).0, [255, 255, 255, 255]);
}

#[test]
fn short_data_and_odd_formats_give_no_picture() {
    assert!(to_rgba(&[0; 3], 1, 1, &BGRX).is_none());
    assert!(to_rgba(&[0; 8], 1, 1, &Format { bits: 8, ..BGRX }).is_none());
    assert!(to_rgba(&[], 0, 1, &BGRX).is_none());
}

#[test]
fn the_wheel_has_four_buttons() {
    assert_eq!(wheel_buttons(0, 2), vec![5, 5]);
    assert_eq!(wheel_buttons(0, -1), vec![4]);
    assert_eq!(wheel_buttons(1, 0), vec![7]);
    assert_eq!(wheel_buttons(-2, 1), vec![5, 6, 6]);
    assert_eq!(wheel_buttons(0, 0).len(), 0);
    assert_eq!(wheel_buttons(0, 100_000).len(), 1000);
}

#[test]
fn a_key_event_state_carries_the_held_modifiers() {
    assert_eq!(state_of(&[XK_CONTROL_L], false), 0x04);
    assert_eq!(state_of(&[XK_CONTROL_L, XK_ALT_L], true), 0x0d);
    assert_eq!(state_of(&[XK_SUPER_L], false), 0x40);
    assert_eq!(state_of(&[], false), 0);
}

#[test]
fn at_spi_roles_get_the_agents_words() {
    assert_eq!(role_word("push button"), "button");
    assert_eq!(role_word("entry"), "text field");
    assert_eq!(role_word("password text"), "text field");
    assert_eq!(role_word("frame"), "window");
    assert_eq!(role_word("menu item"), "menu item");
    assert_eq!(role_word(" check box "), "check box");
    assert_eq!(clip(&"y".repeat(300)).len(), 120);
}

fn frames() -> Vec<(String, [f64; 4])> {
    vec![("Notes".to_owned(), [0.0, 0.0, 800.0, 600.0]), ("Settings".to_owned(), [100.0, 100.0, 300.0, 200.0])]
}

#[test]
fn a_window_matches_its_frame_by_title_and_place() {
    assert_eq!(match_window(&frames(), "Settings", [100.0, 100.0, 300.0, 200.0]), Some(1));
    assert_eq!(match_window(&frames(), "Notes", [8.0, 20.0, 790.0, 590.0]), Some(0), "decorations shift the frame a little");
}

#[test]
fn a_window_falls_back_to_the_place_then_the_title_then_the_only_one() {
    assert_eq!(match_window(&frames(), "renamed", [100.0, 100.0, 300.0, 200.0]), Some(1));
    assert_eq!(match_window(&frames(), "Settings", [900.0, 900.0, 10.0, 10.0]), Some(1));
    assert_eq!(match_window(&frames()[..1], "x", [900.0, 900.0, 10.0, 10.0]), Some(0));
    assert_eq!(match_window(&frames(), "x", [900.0, 900.0, 10.0, 10.0]), None);
    assert_eq!(match_window(&[], "x", [0.0; 4]), None);
}

#[test]
fn a_click_runs_the_usual_action() {
    let names = |v: &[&str]| v.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
    assert_eq!(click_action(&names(&["menu", "click"])), Some(1));
    assert_eq!(click_action(&names(&["Press"])), Some(0));
    assert_eq!(click_action(&names(&["weird", "other"])), Some(0));
    assert_eq!(click_action(&[]), None);
}

#[test]
fn virtual_window_ids_never_meet_x11_ids() {
    assert!(is_virtual(virtual_id(1)));
    assert!(!is_virtual(0x0040_0001));
    assert_ne!(virtual_id(1), virtual_id(2));
}
