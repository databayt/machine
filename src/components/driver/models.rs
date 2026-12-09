use std::{
    collections::HashMap,
    path::PathBuf,
    process::Stdio,
    sync::{LazyLock, Mutex},
    time::Instant,
};

use serde_json::Value;
use tokio::process::Command;

use super::{
    DriverKind, DriverModels, ModelRow,
    args::{valid_effort, valid_model_id},
    config::{EFFORTS, MODELS_TIMEOUT, MODELS_TTL},
    locate::{command_for_in, find_driver, own_session_markers, run_path, search_dirs},
};

fn rows(list: impl IntoIterator<Item = (String, String)>) -> Vec<ModelRow> {
    let mut out: Vec<ModelRow> = Vec::new();
    for (id, name) in list {
        let id = id.trim().to_owned();
        if valid_model_id(&id) && !name.to_ascii_lowercase().contains("fable") && !out.iter().any(|r| r.id == id) {
            let name = if name.trim().is_empty() { id.clone() } else { name.trim().to_owned() };
            out.push(ModelRow { id, name });
        }
    }
    out
}

/// Codex's `~/.codex/models_cache.json`: the models it lists (`visibility` other than `hide`), and the
/// effort levels those support, in the order they first appear. Unreadable JSON gives nothing.
#[must_use]
pub fn parse_codex_models(json: &str) -> (Vec<ModelRow>, Vec<String>) {
    let Ok(v) = serde_json::from_str::<Value>(json) else {
        return (Vec::new(), Vec::new());
    };
    let shown: Vec<&Value> = v["models"].as_array().into_iter().flatten().filter(|m| m["visibility"].as_str() != Some("hide")).collect();
    let models = rows(shown.iter().filter_map(|m| {
        let id = m["slug"].as_str()?;
        Some((id.to_owned(), m["display_name"].as_str().unwrap_or(id).to_owned()))
    }));
    let mut efforts: Vec<String> = Vec::new();
    for m in shown.iter().filter(|m| m["slug"].as_str().is_some_and(|s| models.iter().any(|r| r.id == s))) {
        for level in m["supported_reasoning_levels"].as_array().into_iter().flatten().filter_map(|l| l["effort"].as_str()) {
            if valid_effort(level) && !efforts.iter().any(|e| e == level) {
                efforts.push(level.to_owned());
            }
        }
    }
    (models, efforts)
}

/// `agy models`: tab-separated `id<TAB>name` lines after a progress line ("Fetching available models...").
/// A line without a tab is not a model.
#[must_use]
pub fn parse_agy_models(out: &str) -> Vec<ModelRow> {
    rows(out.lines().filter_map(|l| l.split_once('\t')).map(|(id, name)| (id.to_owned(), name.to_owned())))
}

/// `opencode models`: one `provider/model` id per line.
#[must_use]
pub fn parse_opencode_models(out: &str) -> Vec<ModelRow> {
    rows(out.lines().map(|l| (l.trim().to_owned(), String::new())))
}

/// Remembers a read model list for [`MODELS_TTL`]. Only a list that was read is kept: a failure is retried.
#[derive(Default)]
pub(super) struct ModelCache(HashMap<&'static str, (Instant, DriverModels)>);

impl ModelCache {
    pub(super) fn get(&self, kind: DriverKind, now: Instant) -> Option<DriverModels> {
        self.0.get(kind.binary()).filter(|(at, _)| now.saturating_duration_since(*at) < MODELS_TTL).map(|(_, m)| m.clone())
    }

    pub(super) fn put(&mut self, kind: DriverKind, now: Instant, models: DriverModels) {
        self.0.insert(kind.binary(), (now, models));
    }
}

pub(super) static MODEL_CACHE: LazyLock<Mutex<ModelCache>> = LazyLock::new(Mutex::default);

/// The model list a driver prints for itself (`agy models`, `opencode models`), read the way a run
/// is spawned: no parent-session markers, the installers' dirs on PATH, stdin closed, 15 seconds at most.
async fn list_output(kind: DriverKind) -> Option<String> {
    let dirs = search_dirs();
    let bin = find_driver(kind, &dirs)?;
    let (program, lead) = command_for_in(&bin, &dirs);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    for key in own_session_markers() {
        cmd.env_remove(key);
    }
    cmd.env("PATH", run_path(&dirs)).args(&lead).arg("models").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    if let Some(home) = dirs::home_dir() {
        cmd.current_dir(home);
    }
    let out = tokio::time::timeout(MODELS_TIMEOUT, cmd.output()).await.ok()?.ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// Reads the models of `kind`; `None` when they could not be read.
pub(super) async fn read_models(kind: DriverKind) -> Option<DriverModels> {
    let efforts_of = |list: &[&str]| list.iter().map(|e| (*e).to_owned()).collect::<Vec<_>>();
    match kind {
        DriverKind::Claude => Some(DriverModels {
            kind,
            models: rows([("opus", "Opus"), ("sonnet", "Sonnet"), ("haiku", "Haiku")].map(|(i, n)| (i.to_owned(), n.to_owned()))),
            free_text: false,
            efforts: efforts_of(&EFFORTS),
        }),
        DriverKind::Codex => {
            let home = std::env::var_os("CODEX_HOME").filter(|h| !h.is_empty()).map(PathBuf::from).or_else(|| dirs::home_dir().map(|h| h.join(".codex")))?;
            let json = tokio::fs::read_to_string(home.join("models_cache.json")).await.ok()?;
            let (models, efforts) = parse_codex_models(&json);
            (!models.is_empty()).then_some(DriverModels { kind, models, free_text: false, efforts })
        }
        DriverKind::Agy => {
            let models = parse_agy_models(&list_output(kind).await?);
            (!models.is_empty()).then_some(DriverModels { kind, models, free_text: false, efforts: efforts_of(&EFFORTS) })
        }
        DriverKind::Opencode => {
            let models = parse_opencode_models(&list_output(kind).await?);
            (!models.is_empty()).then_some(DriverModels { kind, models, free_text: true, efforts: Vec::new() })
        }
        // Hermes has no list: the person types a model; Native's are the gateway's combos (`code`, `fast`) (`-m provider/model`).
        DriverKind::Hermes | DriverKind::Native => Some(DriverModels { kind, models: Vec::new(), free_text: true, efforts: Vec::new() }),
        DriverKind::Free | DriverKind::Web => Some(DriverModels { kind, models: Vec::new(), free_text: false, efforts: Vec::new() }),
    }
}
