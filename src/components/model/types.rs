use std::io;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::config::{NVIDIA_MODEL, OMNIROUTE_MODEL, OPENROUTER_MODEL};
use crate::{profile::ProfileError, settings::SettingsError};

/// Which model a run uses.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "model/types.ts")]
pub enum Brain {
    /// The person's own Claude sign-in (default).
    #[default]
    Claude,
    /// NVIDIA's free Nemotron through Free Claude Code.
    Nvidia,
    /// `OpenRouter`'s free router through Free Claude Code.
    OpenRouter,
    /// `OmniRoute`, stacking every free tier.
    OmniRoute,
}

/// The local proxy a free route talks to.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Proxy {
    Fcc,
    OmniRoute,
}

impl Brain {
    pub const ALL: [Brain; 4] = [Brain::Claude, Brain::Nvidia, Brain::OpenRouter, Brain::OmniRoute];

    #[must_use]
    pub fn is_free(self) -> bool {
        self != Brain::Claude
    }

    /// The keychain name of the key this route needs (Claude needs none).
    #[must_use]
    pub fn secret_name(self) -> Option<&'static str> {
        match self {
            Brain::Claude => None,
            Brain::Nvidia => Some("NVIDIA_NIM_API_KEY"),
            Brain::OpenRouter => Some("OPENROUTER_API_KEY"),
            Brain::OmniRoute => Some("OMNIROUTE_API_KEY"),
        }
    }

    /// The model shown in the UI and written as `MODEL` (empty for Claude).
    #[must_use]
    pub fn model(self) -> &'static str {
        match self {
            Brain::Claude => "",
            Brain::Nvidia => NVIDIA_MODEL,
            Brain::OpenRouter => OPENROUTER_MODEL,
            Brain::OmniRoute => OMNIROUTE_MODEL,
        }
    }

    #[must_use]
    pub fn proxy(self) -> Option<Proxy> {
        match self {
            Brain::Claude => None,
            Brain::Nvidia | Brain::OpenRouter => Some(Proxy::Fcc),
            Brain::OmniRoute => Some(Proxy::OmniRoute),
        }
    }

    /// The name shown in the UI and in notices.
    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Brain::Claude => "Claude",
            Brain::Nvidia => "NVIDIA",
            Brain::OpenRouter => "OpenRouter",
            Brain::OmniRoute => "OmniRoute",
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum BrainError {
    #[error("{0} is not installed. Install it in Settings → Model, then try again.")]
    NotInstalled(&'static str),
    #[error("No {0} key is saved. Add it in Settings → Model, then try again.")]
    NoKey(&'static str),
    #[error("The {title} proxy did not start ({detail}). Check Settings → Model.")]
    Proxy { title: &'static str, detail: String },
    #[error("could not find the home folder")]
    NoHome,
    #[error("{0}")]
    Io(#[from] io::Error),
    /// A Providers action failed; the text is one readable line.
    #[error("{0}")]
    Pool(String),
    #[error(transparent)]
    Profile(#[from] ProfileError),
    #[error(transparent)]
    Settings(#[from] SettingsError),
}

impl Serialize for BrainError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// One route as the Model page shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "model/types.ts")]
pub struct RouteStatus {
    pub route: Brain,
    /// The program the route needs is on this computer.
    pub installed: bool,
    /// The route's key is saved (Claude needs none, so it is always true).
    pub key_set: bool,
    /// Something answers on the route's proxy port now.
    pub proxy_up: bool,
    pub model: String,
}

/// The saved choice plus every route's status.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "model/types.ts")]
pub struct BrainView {
    pub current: Brain,
    pub routes: Vec<RouteStatus>,
}
