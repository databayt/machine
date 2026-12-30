//! Where the markdown lives, and where the index goes.

use std::path::{Path, PathBuf};

/// `$KUN_MEMORY_DIR`, else the own space's `memory/` (`crate::space`), else `~/.kun/memory`.
#[must_use]
pub fn memory_root() -> Option<PathBuf> {
    match std::env::var_os("KUN_MEMORY_DIR") {
        Some(p) if !p.is_empty() => Some(PathBuf::from(p)),
        _ => crate::space::root().map(|s| s.join("memory")).or_else(|| dirs::home_dir().map(|h| h.join(".kun/memory"))),
    }
}

/// `$KUN_TEAM_MEMORY_DIR`, else the reserved `memory/` folder of the notes folder (`crate::notes`): the notes sync
/// already carries that folder to every teammate, so team facts need no sync of their own. `None` when the notes
/// folder cannot be made.
#[must_use]
pub fn team_root() -> Option<PathBuf> {
    match std::env::var_os("KUN_TEAM_MEMORY_DIR") {
        Some(p) if !p.is_empty() => Some(PathBuf::from(p)),
        _ => crate::notes::notes_dir().ok().map(|d| d.join(TEAM_FOLDER)),
    }
}

/// The reserved folder of the notes folder that holds the team's facts. The Notes screen leaves it out.
pub const TEAM_FOLDER: &str = "memory";

/// Where the markdown lives.
#[derive(Debug, Clone, Default)]
pub struct Sources {
    /// This computer's own facts (read and write).
    pub me: PathBuf,
    /// `<kun>/.claude/memory/facts` (read only).
    pub org: Option<PathBuf>,
    /// The company's private facts, shared by every teammate through the notes sync (read and write).
    ///
    /// Every registered teammate can read every note, so a fact's `dept` is a recall filter and never a privacy
    /// boundary: do not put anything in `team` that the whole team may not read.
    pub team: Option<PathBuf>,
    /// `~/.claude/projects/*/memory` folders, imported read-only as scope `me`.
    pub imports: Vec<PathBuf>,
    /// Single files other tools keep (`~/.codex/AGENTS.md`, `~/.gemini/GEMINI.md`), imported read-only as scope `me`
    /// when present. A file without frontmatter becomes one fact per `##` section (see `files::parse_loose`).
    pub import_files: Vec<PathBuf>,
    /// `~/.kun/memory/import/`: markdown a person drops there (a chat model's memory export); read only, created lazily.
    pub drop: Option<PathBuf>,
}

/// The folder of dropped imports under the memory root.
pub const DROP_FOLDER: &str = "import";

impl Sources {
    /// The usual places under `root`: `me/` beside the index, kun's checkout, Claude Code's project folders.
    #[must_use]
    pub fn standard(root: &Path) -> Self {
        // An own space remembers what was written in it: no company facts, no team, nothing another tool kept.
        if crate::space::own() {
            return Self { me: root.join("me"), ..Self::default() };
        }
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
        let env_dir = |var: &str, dot: &str| std::env::var_os(var).filter(|p| !p.is_empty()).map(PathBuf::from).or_else(|| home.as_ref().map(|h| h.join(dot)));
        let import_files = [env_dir("CODEX_DIR", ".codex").map(|d| d.join("AGENTS.md")), env_dir("GEMINI_DIR", ".gemini").map(|d| d.join("GEMINI.md"))]
            .into_iter()
            .flatten()
            .filter(|p| p.is_file())
            .collect();
        let drop = root.join(DROP_FOLDER);
        // Created lazily, so a person finds the folder to drop into; a failure only means nothing is imported from it.
        let _ = std::fs::create_dir_all(&drop);
        Self { me: root.join("me"), team: team_root(), org: kun.map(|k| k.join(".claude/memory/facts")), imports, import_files, drop: Some(drop) }
    }
}
