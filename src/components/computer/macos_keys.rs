//! Key names, chords, modifier flags and text chunks for the macOS backend. Pure: nothing here calls the OS, so
//! the tests cover all of it without a screen or a grant.
//!
//! Key codes are the virtual codes of the US layout, which name a physical key. They are used for named keys
//! (`Return`, arrows, `F5`) and for shortcuts (`cmd+a`); on a layout that moves letters (AZERTY, Dvorak) a
//! shortcut letter can land on another key. A single character with no command, control or option held is
//! sent as Unicode (`Key::Char`), so it types what it says on any layout.

use super::backend::{BResult, BackendError};

/// `CGEventFlags` masks, as plain numbers (the tests check them against the real type).
pub(super) const SHIFT: u64 = 0x0002_0000;
pub(super) const CONTROL: u64 = 0x0004_0000;
pub(super) const OPTION: u64 = 0x0008_0000;
pub(super) const COMMAND: u64 = 0x0010_0000;
pub(super) const FUNCTION: u64 = 0x0080_0000;

/// The key code of Return and of Tab: text that holds a line break or a tab presses these.
pub(super) const RETURN: u16 = 36;
pub(super) const TAB: u16 = 48;

/// The most UTF-16 units one synthetic key event carries.
pub(super) const CHUNK_UNITS: usize = 20;

/// One key: a virtual key code, or a character with no code in the table.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Key {
    Code(u16),
    Char(char),
}

/// A parsed chord: the modifiers held, and the key pressed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Chord {
    pub(super) flags: u64,
    pub(super) key: Key,
}

/// A modifier by name: its flag and its own key code (a chord of only modifiers presses that key).
#[must_use]
pub(super) fn modifier(name: &str) -> Option<(u64, u16)> {
    match name.to_lowercase().as_str() {
        "cmd" | "command" | "meta" | "super" => Some((COMMAND, 55)),
        "shift" => Some((SHIFT, 56)),
        "ctrl" | "control" => Some((CONTROL, 59)),
        "alt" | "option" | "opt" => Some((OPTION, 58)),
        "fn" | "function" => Some((FUNCTION, 63)),
        _ => None,
    }
}

/// The flags of a list of modifier names (`shift`, `cmd`, ...).
///
/// # Errors
/// `NotFound` (a bad argument) for a name that is not a modifier.
pub(super) fn parse_modifiers(names: &[String]) -> BResult<u64> {
    names.iter().try_fold(0, |flags, n| modifier(n.trim()).map(|(f, _)| flags | f).ok_or_else(|| BackendError::NotFound(format!("unknown modifier \"{n}\": use cmd, shift, ctrl, alt or fn"))))
}

/// The code of a named key (`Return`, `Escape`, `Left`, `F5`, ...), whatever the case or the separators.
#[must_use]
pub(super) fn named_key(name: &str) -> Option<u16> {
    let n: String = name.chars().filter(|c| !matches!(c, '_' | '-' | ' ')).collect::<String>().to_lowercase();
    let code = match n.as_str() {
        "return" | "enter" => RETURN,
        "tab" => TAB,
        "space" | "spacebar" => 49,
        "delete" | "backspace" => 51,
        "escape" | "esc" => 53,
        "forwarddelete" | "fwddelete" | "del" => 117,
        "home" => 115,
        "end" => 119,
        "pageup" | "pgup" => 116,
        "pagedown" | "pgdn" => 121,
        "left" | "leftarrow" | "arrowleft" => 123,
        "right" | "rightarrow" | "arrowright" => 124,
        "down" | "downarrow" | "arrowdown" => 125,
        "up" | "uparrow" | "arrowup" => 126,
        "help" | "insert" => 114,
        "capslock" => 57,
        _ => return function_key(&n),
    };
    Some(code)
}

fn function_key(n: &str) -> Option<u16> {
    let number: u8 = n.strip_prefix('f')?.parse().ok()?;
    let code = match number {
        1 => 122,
        2 => 120,
        3 => 99,
        4 => 118,
        5 => 96,
        6 => 97,
        7 => 98,
        8 => 100,
        9 => 101,
        10 => 109,
        11 => 103,
        12 => 111,
        13 => 105,
        14 => 107,
        15 => 113,
        16 => 106,
        17 => 64,
        18 => 79,
        19 => 80,
        20 => 90,
        _ => return None,
    };
    Some(code)
}

/// The code of a character on the US layout, and whether it needs Shift (an upper-case letter does).
#[must_use]
pub(super) fn char_key(c: char) -> Option<(u16, bool)> {
    if c == '+' {
        return Some((24, true));
    }
    let shifted = c.is_ascii_uppercase();
    let code = match c.to_ascii_lowercase() {
        'a' => 0,
        's' => 1,
        'd' => 2,
        'f' => 3,
        'h' => 4,
        'g' => 5,
        'z' => 6,
        'x' => 7,
        'c' => 8,
        'v' => 9,
        'b' => 11,
        'q' => 12,
        'w' => 13,
        'e' => 14,
        'r' => 15,
        'y' => 16,
        't' => 17,
        '1' => 18,
        '2' => 19,
        '3' => 20,
        '4' => 21,
        '6' => 22,
        '5' => 23,
        '=' => 24,
        '9' => 25,
        '7' => 26,
        '-' => 27,
        '8' => 28,
        '0' => 29,
        ']' => 30,
        'o' => 31,
        'u' => 32,
        '[' => 33,
        'i' => 34,
        'p' => 35,
        'l' => 37,
        'j' => 38,
        '\'' => 39,
        'k' => 40,
        ';' => 41,
        '\\' => 42,
        ',' => 43,
        '/' => 44,
        'n' => 45,
        'm' => 46,
        '.' => 47,
        '`' => 50,
        ' ' => 49,
        _ => return None,
    };
    Some((code, shifted))
}

/// A chord such as `cmd+shift+4`, `ctrl+a`, `Return`, `alt+F4` or `cmd++` (the plus key).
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
    let flags = if head.is_empty() { 0 } else { parse_modifiers(&head.split('+').map(str::to_owned).collect::<Vec<_>>())? };
    if let Some((flag, code)) = modifier(last) {
        return Ok(Chord { flags: flags | flag, key: Key::Code(code) });
    }
    if let Some(code) = named_key(last) {
        return Ok(Chord { flags, key: Key::Code(code) });
    }
    let mut chars = last.chars();
    if let (Some(c), None) = (chars.next(), chars.next()) {
        let shortcut = flags & (COMMAND | CONTROL | OPTION) != 0;
        return Ok(match char_key(c).filter(|_| shortcut) {
            Some((code, shifted)) => Chord { flags: if shifted { flags | SHIFT } else { flags }, key: Key::Code(code) },
            None => Chord { flags, key: Key::Char(c) },
        });
    }
    Err(BackendError::NotFound(format!("unknown key \"{last}\"")))
}

/// A run of text to type: characters sent as Unicode, or a key the text holds (Return, Tab).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Piece {
    Units(Vec<u16>),
    Return,
    Tab,
}

/// Text as pieces: line breaks and tabs press their keys, the rest goes in runs of at most
/// [`CHUNK_UNITS`] UTF-16 units, never cutting a character in two. `\r\n` is one line break.
#[must_use]
pub(super) fn pieces(text: &str) -> Vec<Piece> {
    let mut out: Vec<Piece> = Vec::new();
    let mut run: Vec<u16> = Vec::new();
    let flush = |run: &mut Vec<u16>, out: &mut Vec<Piece>| {
        if !run.is_empty() {
            out.push(Piece::Units(std::mem::take(run)));
        }
    };
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\r' | '\n' => {
                if c == '\r' && chars.peek() == Some(&'\n') {
                    chars.next();
                }
                flush(&mut run, &mut out);
                out.push(Piece::Return);
            }
            '\t' => {
                flush(&mut run, &mut out);
                out.push(Piece::Tab);
            }
            _ => {
                let mut buf = [0_u16; 2];
                let units = c.encode_utf16(&mut buf);
                if run.len() + units.len() > CHUNK_UNITS {
                    flush(&mut run, &mut out);
                }
                run.extend_from_slice(units);
            }
        }
    }
    flush(&mut run, &mut out);
    out
}

/// Whether two menu titles are the same item: case and a trailing ellipsis (`Save…`, `Save...`) are ignored.
#[must_use]
pub(super) fn same_title(a: &str, b: &str) -> bool {
    fn norm(s: &str) -> String {
        s.trim().trim_end_matches(['\u{2026}', '.']).trim().to_lowercase()
    }
    norm(a) == norm(b)
}

/// A count as a float (counts here are tiny).
#[must_use]
#[allow(clippy::cast_precision_loss, reason = "counts of events and nodes, far below 2^52")]
pub(super) fn count_f(n: usize) -> f64 {
    n as f64
}

/// A whole number of scroll lines from the executor's `i32`, clamped to what an event carries.
#[must_use]
pub(super) fn wheel(n: i32) -> i32 {
    n.clamp(-1000, 1000)
}
