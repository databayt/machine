use serde::Serialize;
use ts_rs::TS;

// ---------------------------------------------------------------------------------------------
// The Support department's five subs: channels, guides, videos, gaps and reports. Read-only, masked.
// ---------------------------------------------------------------------------------------------

/// One message a door received, as the desk may show it: a chat label and masked text, never a name or a number.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct ChannelRow {
    pub at: Option<String>,
    /// The chat's label (`admin`, a sender role) or the door's name.
    pub chat: String,
    /// The scrubbed text, masked again and cut short.
    pub text: String,
    pub case_id: Option<String>,
}

/// One door of the support line: `whatsapp`, `chatbot`, `report` or `help`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Channel {
    pub door: String,
    /// Works (true), fails (false) or unknown (null: not wired, switched off or nothing written yet).
    pub ok: Option<bool>,
    /// Why it fails or is unknown: `no-access`, `missing`, `error`, `http`, `off`, `not-wired`, `unknown`.
    pub reason: Option<String>,
    pub last_at: Option<String>,
    #[serde(rename = "count24h")]
    #[ts(rename = "count24h")]
    pub count_24h: u32,
    /// Newest first, at most ten.
    pub latest: Vec<ChannelRow>,
}

/// A help-center guide (`content/docs-{ar,en}/support/<slug>.mdx` in hogwarts).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct HelpGuide {
    pub slug: String,
    pub title_en: String,
    pub title_ar: String,
    /// The languages that have the page: `ar`, `en`.
    pub langs: Vec<String>,
    /// The manifest ids of the videos its flow has (`add-student/video-ar`).
    pub videos: Vec<String>,
}

/// A video of the hogwarts media manifest.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct HelpVideo {
    pub id: String,
    pub title_en: String,
    pub title_ar: String,
    pub poster: Option<String>,
    /// The mp4 every browser plays (H.264 first), on the CDN.
    pub url: String,
    pub seconds: Option<f64>,
    /// The slugs of the guides that show it.
    pub guides: Vec<String>,
}

/// A question the knowledge base could not answer, with how often it came.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Gap {
    /// The first asker's scrubbed text, masked again.
    pub symptom: String,
    pub topic: String,
    pub count: u32,
    pub last_at: Option<String>,
    /// The newest case of the group (what a recorded answer is written for).
    pub case_id: String,
}

/// An open user report on GitHub.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub repo: String,
    pub number: u32,
    pub title: String,
    pub url: String,
    pub created_at: Option<String>,
    /// `accepted`, `verified`, `team`, `needs-human`, `low-confidence` or `legacy`.
    pub lane: String,
}
