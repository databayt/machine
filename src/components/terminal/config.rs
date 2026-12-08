pub(super) const MAX_TERMINALS: usize = 12;
pub(super) const MAX_WRITE_BYTES: usize = 64 * 1024;
pub(super) const MAX_DIM: u16 = 500;
pub(super) const MAX_NAME_CHARS: usize = 40;
/// Scrollback kept per session.
pub(super) const SCROLLBACK_BYTES: usize = 512 * 1024;

pub(super) const ZSH: [&str; 3] = ["/bin/zsh", "-l", "-i"];
pub(super) const BASH: [&str; 3] = ["/bin/bash", "-l", "-i"];

/// The most characters of a conversation kept in its file; the newest turns win.
pub(super) const CONTEXT_MAX_CHARS: usize = 200_000;
/// Files kept in the handoff folder.
pub(super) const CONTEXT_KEEP: usize = 40;
/// The most characters of the source's name kept in the file's title.
pub(super) const SOURCE_MAX_CHARS: usize = 60;

/// The grid a fix session starts at, until the Terminal tab attaches and sends its own size.
pub(super) const FIX_GRID: (u16, u16) = (120, 32);

/// What kinds of terminal fix the page may ask for.
pub(crate) const FIX_KINDS: [&str; 4] = ["fix", "uninstall", "bootstrap", "config"];
