//! A tool a run may load (blender, filmcraft) and why one is refused.

use std::path::{Path, PathBuf};

use crate::{model::Brain, driver::DriverKind};

use super::types::ChatError;

/// A tool a run may load (`ask`'s `tool`): kun's catalog server it adds, as a Claude run.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum ToolKind {
    Blender,
    Filmcraft,
}

impl ToolKind {
    /// The allow-list: `blender` and `filmcraft`; anything else rejects the call.
    pub(super) fn parse(raw: Option<&str>) -> Result<Option<Self>, ChatError> {
        match raw {
            None => Ok(None),
            Some("blender") => Ok(Some(Self::Blender)),
            Some("filmcraft") => Ok(Some(Self::Filmcraft)),
            Some(_) => Err(ChatError::BadTool),
        }
    }

    fn id(self) -> &'static str {
        match self {
            Self::Blender => "blender",
            Self::Filmcraft => "filmcraft",
        }
    }

    /// The name of its server in kun's `.claude/mcp.json` catalog.
    pub(super) fn server(self) -> &'static str {
        match self {
            Self::Blender => "blender-lab",
            Self::Filmcraft => "filmcraft",
        }
    }
}

/// Why a tool run cannot start as asked: a tool is a Claude run, and only the person's own Claude.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum ToolRefusal {
    /// The profile fixes another agent.
    Locked(DriverKind),
    /// A free route is configured in Settings.
    FreeRoute,
}

/// The reason a tool run is refused, from the driver the profile locks (if any) and the configured route.
pub(super) fn tool_refusal(locked: Option<DriverKind>, brain: Brain) -> Option<ToolRefusal> {
    match locked {
        Some(driver) if driver != DriverKind::Claude => Some(ToolRefusal::Locked(driver)),
        _ if brain.is_free() => Some(ToolRefusal::FreeRoute),
        _ => None,
    }
}

pub(super) fn tool_refusal_text(why: ToolRefusal, tool: ToolKind, arabic: bool) -> String {
    let name = tool.id();
    match (why, arabic) {
        (ToolRefusal::Locked(d), false) => format!("{name} runs on Claude, but this machine's profile fixes {}. Ask a lead to change the profile.", d.binary()),
        (ToolRefusal::Locked(d), true) => format!("أداة {name} تعمل على Claude، لكن ملف هذا الجهاز يثبّت {}. اطلب من المسؤول تغيير الملف.", d.binary()),
        (ToolRefusal::FreeRoute, false) => format!("{name} runs on your own Claude, but a free route is chosen in Settings → Model. Switch it back to Claude and send again."),
        (ToolRefusal::FreeRoute, true) => format!("أداة {name} تعمل على Claude الخاص بك، لكن مساراً مجانياً مختار في الإعدادات ← النموذج. أعده إلى Claude ثم أرسل من جديد."),
    }
}

/// Writes the `--mcp-config` file of a tool run under `dir` (the app's machine folder, never a repo clone):
/// kun's catalog entry of its server, without the catalog's own `$` keys, description and env. Returns its path.
/// The catalog's two tool servers are programs (`command`), which `pack::mcp_servers` (url servers) skips.
pub(super) fn tool_config(kun: &Path, dir: &Path, tool: ToolKind) -> Result<PathBuf, ChatError> {
    let missing = || ChatError::ToolMissing(tool.id());
    let catalog: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(kun.join(".claude/mcp.json")).map_err(|_| missing())?).map_err(|_| missing())?;
    let entry = catalog["mcpServers"][tool.server()].as_object().filter(|e| e.get("command").is_some_and(serde_json::Value::is_string)).ok_or_else(missing)?;
    let clean: serde_json::Map<String, serde_json::Value> =
        entry.iter().filter(|(k, _)| !k.starts_with('$') && *k != "description" && *k != "env").map(|(k, v)| (k.clone(), v.clone())).collect();
    let body = serde_json::to_string_pretty(&serde_json::json!({ "mcpServers": { tool.server(): clean } })).map_err(|_| missing())?;
    let folder = dir.join("tools");
    std::fs::create_dir_all(&folder).map_err(|_| missing())?;
    let file = folder.join(format!("mcp-{}.json", tool.id()));
    std::fs::write(&file, body + "\n").map_err(|_| missing())?;
    Ok(file)
}

/// The flags that load `tool`'s server, from a file in the app's own folder. Reads disk off the async thread.
pub(super) async fn tool_flags(tool: ToolKind) -> Result<Vec<String>, ChatError> {
    tokio::task::spawn_blocking(move || {
        let kun = crate::pack::kun_dir()?;
        let dir = crate::pack::machine_dir()?;
        tool_config(&kun, &dir, tool).map(|file| vec!["--mcp-config".to_owned(), file.display().to_string()])
    })
    .await
    .unwrap_or_else(|e| Err(ChatError::Pack(crate::pack::PackError::Profile(e.to_string()))))
}
