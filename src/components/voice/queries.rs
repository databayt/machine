use std::time::Duration;

use tauri::ipc::Request;

use super::{
    hotwords, model,
    model::Model,
    tts,
    types::{ModelStatus, VoiceStatus},
};

pub(super) fn header<'a>(request: &'a Request<'_>, name: &str) -> Option<&'a str> {
    request.headers().get(name).and_then(|v| v.to_str().ok())
}

/// The last `voice_status`, kept in memory 60 s and on disk 24 h: `say -v ?` costs a second or more, so
/// a launch answers from the last run's snapshot and refreshes behind it (`voice://fresh`).
pub(super) static STATUS: crate::ttl::swr::Swr<(), VoiceStatus> =
    crate::ttl::swr::Swr::new("voice_status", Duration::from_mins(1)).max_age(Duration::from_hours(24));

pub(super) async fn status_now() -> VoiceStatus {
    let (tts, arabic_voice) = tts::availability().await;
    VoiceStatus {
        built: cfg!(feature = "voice"),
        model_ready: model::is_ready(&model::model_path(Model::DEFAULT), Model::DEFAULT),
        model_mb: Model::DEFAULT.mb(),
        models: Model::ALL
            .iter()
            .map(|&m| ModelStatus {
                id: m.id().into(),
                mb: m.mb(),
                ready: model::is_ready(&model::model_path(m), m),
                default: m == Model::DEFAULT,
            })
            .collect(),
        models_dir: model::models_dir().display().to_string(),
        tts,
        arabic_voice,
    }
}

/// The hotword inputs the headers and kun's files give, owned.
pub(super) struct OwnedScope {
    department: Option<String>,
    repo_blocks: Vec<String>,
    block: Option<String>,
    sub_keywords: Vec<String>,
}

impl OwnedScope {
    pub(super) fn as_scope(&self) -> hotwords::Scope<'_> {
        hotwords::Scope {
            department: self.department.as_deref(),
            repo_blocks: &self.repo_blocks,
            block: self.block.as_deref(),
            sub_keywords: &self.sub_keywords,
        }
    }
}

/// Reads `x-dept`, `x-repo`, `x-sub` and `x-block` (each only when a plain name) and looks the
/// repo's blocks up in `~/.claude/kun-index.json` and the sub's keywords in the department's pack.
pub(super) fn scope_of(request: &Request<'_>) -> OwnedScope {
    scope_from(header(request, "x-dept"), header(request, "x-repo"), header(request, "x-sub"), header(request, "x-block"))
}

/// The same scope from plain values (a session's start arguments).
pub(super) fn scope_from(dept: Option<&str>, repo: Option<&str>, sub: Option<&str>, block: Option<&str>) -> OwnedScope {
    let department = hotwords::plain_id(dept);
    let repo = hotwords::plain_id(repo);
    let sub = hotwords::plain_id(sub);
    let block = hotwords::plain_id(block).map(str::to_owned);
    let repo_blocks = repo
        .and_then(|r| {
            let json = dirs::home_dir().and_then(|h| std::fs::read_to_string(h.join(".claude/kun-index.json")).ok())?;
            Some(hotwords::block_names_from_index(&json, r))
        })
        .unwrap_or_default();
    let sub_keywords = department
        .zip(sub)
        .and_then(|(d, s)| {
            let dir = crate::pack::kun_dir().ok()?;
            let json = std::fs::read_to_string(dir.join("departments").join(d).join("pack.json")).ok()?;
            Some(hotwords::sub_keywords_from_pack(&json, s))
        })
        .unwrap_or_default();
    OwnedScope { department: department.map(str::to_owned), repo_blocks, block, sub_keywords }
}

/// `~/.kun` (the vocabulary file lives beside the machine folder).
pub(super) fn kun_home() -> Option<std::path::PathBuf> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Some(std::path::PathBuf::from(p)),
        _ => dirs::home_dir().map(|h| h.join(".kun")),
    }
}
