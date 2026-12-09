//! Linux: key names, chords and text as X11 keysyms. Pure: nothing here calls the X server, so the tests run on
//! every system and the backend only turns keysyms into key codes.
//!
//! A chord names its modifiers the way the gate does: `cmd`, `super`, `win`, `meta` are the Super key, `ctrl`,
//! `alt` and `shift` are themselves. A single character with no modifier is typed by its keysym, so it arrives
//! as written on any layout.
#![cfg_attr(not(target_os = "linux"), allow(dead_code, reason = "only the Linux backend presses keys; the tests run everywhere"))]

use super::backend::{BResult, BackendError};

pub(super) const XK_BACKSPACE: u32 = 0xff08;
pub(super) const XK_TAB: u32 = 0xff09;
pub(super) const XK_RETURN: u32 = 0xff0d;
pub(super) const XK_SHIFT_L: u32 = 0xffe1;
pub(super) const XK_CONTROL_L: u32 = 0xffe3;
pub(super) const XK_ALT_L: u32 = 0xffe9;
pub(super) const XK_SUPER_L: u32 = 0xffeb;

/// The most characters of text sent between two flushes of the X connection.
pub(super) const CHUNK: usize = 32;

/// A parsed chord: the modifiers held (keysyms, in press order) and the key pressed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Chord {
    pub(super) mods: Vec<u32>,
    pub(super) key: u32,
}

/// One key transition.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Stroke {
    pub(super) keysym: u32,
    pub(super) down: bool,
}

/// A modifier by name.
#[must_use]
pub(super) fn modifier(name: &str) -> Option<u32> {
    match name.trim().to_lowercase().as_str() {
        "cmd" | "command" | "meta" | "super" | "win" | "windows" => Some(XK_SUPER_L),
        "shift" => Some(XK_SHIFT_L),
        "ctrl" | "control" => Some(XK_CONTROL_L),
        "alt" | "option" | "opt" => Some(XK_ALT_L),
        _ => None,
    }
}

/// The modifier keysyms of a list of names, without repeats.
///
/// # Errors
/// `NotFound` (a bad argument) for a name that is not a modifier.
pub(super) fn parse_modifiers(names: &[String]) -> BResult<Vec<u32>> {
    let mut out: Vec<u32> = Vec::new();
    for n in names {
        let k = modifier(n).ok_or_else(|| BackendError::NotFound(format!("unknown modifier \"{n}\": use super, shift, ctrl or alt")))?;
        if !out.contains(&k) {
            out.push(k);
        }
    }
    Ok(out)
}

/// The keysym of a named key (`Return`, `Escape`, `Left`, `F5`, ...), whatever the case or the separators.
#[must_use]
pub(super) fn named_key(name: &str) -> Option<u32> {
    let n: String = name.chars().filter(|c| !matches!(c, '_' | '-' | ' ')).collect::<String>().to_lowercase();
    let k = match n.as_str() {
        "return" | "enter" => XK_RETURN,
        "tab" => XK_TAB,
        "space" | "spacebar" => 0x20,
        "delete" | "backspace" => XK_BACKSPACE,
        "escape" | "esc" => 0xff1b,
        "forwarddelete" | "fwddelete" | "del" => 0xffff,
        "home" => 0xff50,
        "left" | "leftarrow" | "arrowleft" => 0xff51,
        "up" | "uparrow" | "arrowup" => 0xff52,
        "right" | "rightarrow" | "arrowright" => 0xff53,
        "down" | "downarrow" | "arrowdown" => 0xff54,
        "pageup" | "pgup" => 0xff55,
        "pagedown" | "pgdn" => 0xff56,
        "end" => 0xff57,
        "insert" | "help" => 0xff63,
        "capslock" => 0xffe5,
        "printscreen" => 0xff61,
        "menu" | "apps" => 0xff67,
        _ => return function_key(&n),
    };
    Some(k)
}

fn function_key(n: &str) -> Option<u32> {
    let number: u32 = n.strip_prefix('f')?.parse().ok()?;
    (1..=35).contains(&number).then(|| 0xffbe + number - 1)
}

/// The keysym of a character: Latin-1 is its own code point, anything else is `0x0100_0000 + code point`.
#[must_use]
pub(super) fn char_keysym(c: char) -> u32 {
    let cp = u32::from(c);
    if (0x20..=0x7e).contains(&cp) || (0xa0..=0xff).contains(&cp) { cp } else { 0x0100_0000 + cp }
}

/// A chord such as `ctrl+shift+4`, `ctrl+a`, `Return`, `alt+F4` or `ctrl++` (the plus key).
///
/// # Errors
/// `NotFound` (a bad argument) for an empty chord, an unknown modifier or an unknown key.
pub(super) fn parse_chord(chord: &str) -> BResult<Chord> {
    let chord = chord.trim();
    if chord.is_empty() {
        return Err(BackendError::NotFound("the key chord is empty".to_owned()));
    }
    let (head, last) = if chord == "+" {
        ("", "+")
    } else if let Some(head) = chord.strip_suffix("++") {
        (head, "+")
    } else {
        chord.rsplit_once('+').map_or(("", chord), |(head, last)| (head, last.trim()))
    };
    let mut mods = if head.is_empty() { Vec::new() } else { parse_modifiers(&head.split('+').map(str::to_owned).collect::<Vec<_>>())? };
    if let Some(k) = modifier(last) {
        return Ok(Chord { mods, key: k });
    }
    if let Some(k) = named_key(last) {
        return Ok(Chord { mods, key: k });
    }
    let mut chars = last.chars();
    if let (Some(c), None) = (chars.next(), chars.next()) {
        // An upper-case letter in a shortcut is the lower-case key with Shift held.
        if c.is_ascii_uppercase() && !mods.is_empty() {
            if !mods.contains(&XK_SHIFT_L) {
                mods.push(XK_SHIFT_L);
            }
            return Ok(Chord { mods, key: char_keysym(c.to_ascii_lowercase()) });
        }
        return Ok(Chord { mods, key: char_keysym(c) });
    }
    Err(BackendError::NotFound(format!("unknown key \"{last}\"")))
}

/// The key transitions of a chord pressed once: modifiers down, key down, key up, modifiers up (reversed).
#[must_use]
pub(super) fn press(chord: &Chord) -> Vec<Stroke> {
    let mut out: Vec<Stroke> = chord.mods.iter().map(|m| Stroke { keysym: *m, down: true }).collect();
    out.push(Stroke { keysym: chord.key, down: true });
    out.push(Stroke { keysym: chord.key, down: false });
    out.extend(chord.mods.iter().rev().map(|m| Stroke { keysym: *m, down: false }));
    out
}

/// One thing to type: a character (by keysym), or a line break or tab (their keys).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Piece {
    Sym(u32),
    Return,
    Tab,
}

/// Text as pieces; `\r\n` is one line break.
#[must_use]
pub(super) fn pieces(text: &str) -> Vec<Piece> {
    let mut out = Vec::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\r' | '\n' => {
                if c == '\r' && chars.peek() == Some(&'\n') {
                    chars.next();
                }
                out.push(Piece::Return);
            }
            '\t' => out.push(Piece::Tab),
            _ => out.push(Piece::Sym(char_keysym(c))),
        }
    }
    out
}

/// Where a keysym sits in a keyboard mapping: `keycodes` is the table from `GetKeyboardMapping`
/// (`per` keysyms for each keycode starting at `first`). Column 0 is the plain key, column 1 the shifted one.
/// `None` when the layout has no plain or shifted key for it (the caller binds a spare key temporarily).
#[must_use]
pub(super) fn find_key(table: &[u32], per: usize, first: u8, keysym: u32) -> Option<(u8, bool)> {
    if per == 0 {
        return None;
    }
    let mut best: Option<(u8, bool)> = None;
    for (i, row) in table.chunks(per).enumerate() {
        let code = u8::try_from(usize::from(first) + i).ok()?;
        for (col, sym) in row.iter().take(2).enumerate() {
            if *sym == keysym {
                if col == 0 {
                    return Some((code, false));
                }
                best.get_or_insert((code, true));
            }
        }
    }
    best
}

/// A keycode with no keysym at all, to borrow for a character the layout lacks.
#[must_use]
pub(super) fn spare_key(table: &[u32], per: usize, first: u8) -> Option<u8> {
    if per == 0 {
        return None;
    }
    table.chunks(per).enumerate().rev().find(|(_, row)| row.iter().all(|s| *s == 0)).and_then(|(i, _)| u8::try_from(usize::from(first) + i).ok())
}

/// The wheel buttons for scroll lines: 4 up, 5 down, 6 left, 7 right (`dy > 0` down, `dx > 0` right).
#[must_use]
pub(super) fn wheel_buttons(dx: i32, dy: i32) -> Vec<u8> {
    let n = |v: i32| usize::try_from(v.unsigned_abs().min(1000)).unwrap_or(0);
    let mut out = vec![if dy > 0 { 5 } else { 4 }; n(dy)];
    out.extend(vec![if dx > 0 { 7 } else { 6 }; n(dx)]);
    out
}

/// The modifier bits of a chord's modifiers, as a key event's state (Shift 1, Control 4, Alt 8, Super 64).
#[must_use]
pub(super) fn state_of(mods: &[u32], shift: bool) -> u16 {
    let mut bits = 0_u16;
    for m in mods {
        bits |= match *m {
            XK_SHIFT_L => 0x01,
            XK_CONTROL_L => 0x04,
            XK_ALT_L => 0x08,
            XK_SUPER_L => 0x40,
            _ => 0,
        };
    }
    if shift { bits | 0x01 } else { bits }
}
