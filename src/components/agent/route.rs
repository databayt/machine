//! Which model a headless run talks to. The app's own routing (the brain) takes this over when the agent is wired
//! in; this file only knows the three local doors the headless entry needs.

use std::{sync::Arc, time::Duration};

use super::wire::{Auth, Wire, chat::Chat, messages::Messages};
use crate::profile::{OsStore, SecretStore};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Route {
    OmniRoute,
    Fcc,
    Local,
}

impl Route {
    #[must_use]
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "omniroute" => Some(Self::OmniRoute),
            "fcc" => Some(Self::Fcc),
            "local" => Some(Self::Local),
            _ => None,
        }
    }
}

pub struct Resolved {
    pub wire: Arc<dyn Wire>,
    pub model: String,
    pub window: u64,
}

/// The gateway key: the env first, then the keychain entry kun's `omni.mjs mint-key` and the Providers page keep.
fn omniroute_key() -> Option<String> {
    std::env::var("OMNIROUTE_API_KEY").ok().filter(|k| !k.trim().is_empty()).or_else(|| OsStore.get("OMNIROUTE_API_KEY").ok().flatten())
}

/// # Errors
/// When the route needs a key that is not saved.
pub fn resolve(route: Route, model: Option<&str>) -> Result<Resolved, String> {
    let backoff = Duration::from_millis(800);
    Ok(match route {
        Route::OmniRoute => {
            let key = omniroute_key().ok_or("no OMNIROUTE_API_KEY (env or keychain): run `omni.mjs mint-key` or add it in Providers")?;
            // `code` is kun's ranked chain over the providers the person connected.
            Resolved { wire: Arc::new(Messages::new("http://127.0.0.1:20128", Auth::Bearer(key)).with_backoff(backoff)), model: model.unwrap_or("code").into(), window: 128_000 }
        }
        Route::Fcc => Resolved {
            // Free Claude Code takes any non-empty token while its own auth is off and picks the model itself.
            wire: Arc::new(Messages::new("http://127.0.0.1:8082", Auth::Bearer("freecc".into())).with_backoff(backoff)),
            model: model.unwrap_or("claude-sonnet-4-5").into(),
            window: 128_000,
        },
        Route::Local => Resolved {
            // ondevice's llama-server (ondevice/serve.rs PORT and ALIAS).
            wire: Arc::new(Chat::new("http://127.0.0.1:18391/v1", Auth::None).with_backoff(backoff)),
            model: model.unwrap_or("kun-front-2b").into(),
            window: 8_000,
        },
    })
}
