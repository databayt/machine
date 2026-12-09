//! Windows: key names, chords and text as plain virtual-key numbers. Pure: nothing here calls the OS, so the tests
//! run on every system and the backend only turns these into `INPUT` records.
//!
//! A chord names its modifiers the way the gate does: `cmd`, `super`, `win`, `meta` are the Windows key
//! (`VK_LWIN`), `ctrl`, `alt` and `shift` are themselves. A single character with no modifier
//! held is typed as Unicode, so it arrives as written on any keyboard layout; with any modifier held a letter or
//! digit is its virtual key and any other character is looked up on the live layout by the backend.
#![cfg_attr(not(windows), allow(dead_code, reason = "only the Windows backend presses keys; the tests run everywhere"))]

use super::backend::{BResult, BackendError};

pub(super) const VK_BACK: u16 = 0x08;
pub(super) const VK_TAB: u16 = 0x09;
pub(super) const VK_RETURN: u16 = 0x0D;
pub(super) const VK_SHIFT: u16 = 0x10;
pub(super) const VK_CONTROL: u16 = 0x11;
pub(super) const VK_MENU: u16 = 0x12;
pub(super) const VK_LWIN: u16 = 0x5B;

/// The most UTF-16 units one burst of Unicode key events carries before the backend yields.
pub(super) const CHUNK_UNITS: usize = 32;

/// One key: a virtual key, or a character the backend resolves (Unicode event, or the layout's own key).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Key {
    Vk(u16),
    Char(char),
}

/// A parsed chord: the modifiers held (virtual keys, in press order) and the key pressed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Chord {
    pub(super) mods: Vec<u16>,
    pub(super) key: Key,
}

/// One key transition.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Stroke {
    pub(super) key: Key,
    pub(super) down: bool,
}

/// A modifier by name.
#[must_use]
pub(super) fn modifier(name: &str) -> Option<u16> {
    match name.trim().to_lowercase().as_str() {
        "cmd" | "command" | "meta" | "super" | "win" | "windows" => Some(VK_LWIN),
        "shift" => Some(VK_SHIFT),
        "ctrl" | "control" => Some(VK_CONTROL),
        "alt" | "option" | "opt" => Some(VK_MENU),
        _ => None,
    }
}

/// The modifier virtual keys of a list of names (`shift`, `cmd`, ...), without repeats.
///
/// # Errors
/// `NotFound` (a bad argument) for a name that is not a modifier. Windows has no `fn` key to press.
pub(super) fn parse_modifiers(names: &[String]) -> BResult<Vec<u16>> {
    let mut out: Vec<u16> = Vec::new();
    for n in names {
        let vk = modifier(n).ok_or_else(|| BackendError::NotFound(format!("unknown modifier \"{n}\": use win, shift, ctrl or alt")))?;
        if !out.contains(&vk) {
            out.push(vk);
        }
    }
    Ok(out)
}

/// The virtual key of a named key (`Return`, `Escape`, `Left`, `F5`, ...), whatever the case or the separators.
#[must_use]
pub(super) fn named_key(name: &str) -> Option<u16> {
    let n: String = name.chars().filter(|c| !matches!(c, '_' | '-' | ' ')).collect::<String>().to_lowercase();
    let vk = match n.as_str() {
        "return" | "enter" => VK_RETURN,
        "tab" => VK_TAB,
        "space" | "spacebar" => 0x20,
        "delete" | "backspace" => VK_BACK,
        "escape" | "esc" => 0x1B,
        "forwarddelete" | "fwddelete" | "del" => 0x2E,
        "home" => 0x24,
        "end" => 0x23,
        "pageup" | "pgup" => 0x21,
        "pagedown" | "pgdn" => 0x22,
        "left" | "leftarrow" | "arrowleft" => 0x25,
        "up" | "uparrow" | "arrowup" => 0x26,
        "right" | "rightarrow" | "arrowright" => 0x27,
        "down" | "downarrow" | "arrowdown" => 0x28,
        "insert" | "help" => 0x2D,
        "capslock" => 0x14,
        "printscreen" => 0x2C,
        "menu" | "apps" => 0x5D,
        _ => return function_key(&n),
    };
    Some(vk)
}

fn function_key(n: &str) -> Option<u16> {
    let number: u16 = n.strip_prefix('f')?.parse().ok()?;
    (1..=24).contains(&number).then(|| 0x70 + number - 1)
}

/// The virtual key of a letter or digit (they are their upper-case ASCII code), and whether Shift is needed.
#[must_use]
pub(super) fn alnum_key(c: char) -> Option<(u16, bool)> {
    match c {
        'a'..='z' => Some((u16::try_from(u32::from(c.to_ascii_uppercase())).ok()?, false)),
        'A'..='Z' => Some((u16::try_from(u32::from(c)).ok()?, true)),
        '0'..='9' => Some((u16::try_from(u32::from(c)).ok()?, false)),
        _ => None,
    }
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
    if let Some(vk) = modifier(last) {
        return Ok(Chord { mods, key: Key::Vk(vk) });
    }
    if let Some(vk) = named_key(last) {
        return Ok(Chord { mods, key: Key::Vk(vk) });
    }
    let mut chars = last.chars();
    if let (Some(c), None) = (chars.next(), chars.next()) {
        if !mods.is_empty() && let Some((vk, shifted)) = alnum_key(c) {
            if shifted && !mods.contains(&VK_SHIFT) {
                mods.push(VK_SHIFT);
            }
            return Ok(Chord { mods, key: Key::Vk(vk) });
        }
        return Ok(Chord { mods, key: Key::Char(c) });
    }
    Err(BackendError::NotFound(format!("unknown key \"{last}\"")))
}

/// The key transitions of a chord pressed once: modifiers down, key down, key up, modifiers up (reversed).
#[must_use]
pub(super) fn press(chord: &Chord) -> Vec<Stroke> {
    let mut out: Vec<Stroke> = chord.mods.iter().map(|m| Stroke { key: Key::Vk(*m), down: true }).collect();
    out.push(Stroke { key: chord.key, down: true });
    out.push(Stroke { key: chord.key, down: false });
    out.extend(chord.mods.iter().rev().map(|m| Stroke { key: Key::Vk(*m), down: false }));
    out
}

/// Keys that need the extended-key flag so they are not read as their numeric-pad twins.
#[must_use]
pub(super) fn is_extended(vk: u16) -> bool {
    matches!(vk, 0x21..=0x28 | 0x2C | 0x2D | 0x2E | 0x5B | 0x5C | 0x5D | 0x6F)
}

/// A run of text to type: UTF-16 units sent as Unicode events, or a key the text holds.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Piece {
    Units(Vec<u16>),
    Return,
    Tab,
}

/// Text as pieces: line breaks and tabs press their keys, the rest goes in runs of at most [`CHUNK_UNITS`]
/// UTF-16 units, never cutting a character in two. `\r\n` is one line break.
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
