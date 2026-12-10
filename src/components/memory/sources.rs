//! Where the markdown lives, and where the index goes.

use std::path::{Path, PathBuf};

/// `$KUN_MEMORY_DIR`, else `~/.kun/memory`.
#[must_use]
pub fn memory_root() -> Option<PathBuf> {
    match std::env::var_os("KUN_MEMORY_DIR") {
        Some(p) if !p.is_empty() => Some(PathBuf::from(p)),
        _ => dirs::home_dir().map(|h| h.join(".kun/memory")),
    }
}

/// Where the markdown lives.
#[derive(Debug, Clone)]
pub struct Sources {
    /// This computer's own facts (read and write).
    pub me: PathBuf,
    /// `<kun>/.claude/memory/facts` (read only).
    pub org: Option<PathBuf>,
    /// `~/.claude/projects/*/memory` folders, imported read-only as scope `me`.
    pub imports: Vec<PathBuf>,
}

impl Sources {
    /// The usual places under `root`: `me/` beside the index, kun's checkout, Claude Code's project folders.
    #[must_use]
    pub fn standard(root: &Path) -> Self {
        let home = dirs::home_dir();
        let kun = std::env::var_os("KUN_DIR").filter(|p| !p.is_empty()).map(PathBuf::from).or_else(|| home.as_ref().map(|h| h.join("kun")));
        let claude = std::env::var_os("CLAUDE_DIR").filter(|p| !p.is_empty()).map(PathBuf::from).or_else(|| home.as_ref().map(|h| h.join(".claude")));
        let imports = claude
            .map(|c| c.join("projects"))
            .and_then(|p| std::fs::read_dir(p).ok())
            .into_iter()
            .flatten()
            .filter_map(Result::ok)
            .map(|e| e.path().join("memory"))
            .filter(|p| p.is_dir())
            .collect();
        Self { me: root.join("me"), org: kun.map(|k| k.join(".claude/memory/facts")), imports }
    }
}
