use serde::Serialize;
use ts_rs::TS;

/// One home the photo engine tried, newest first.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "homes/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Home {
    pub code: String,
    pub state: String,
    pub title: Option<String>,
    pub why: Option<String>,
    pub photos: Option<u32>,
    pub urls: Vec<String>,
    pub board: Option<String>,
}

/// The photo engine's numbers and its last homes.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "homes/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Photos {
    pub live: u32,
    pub waiting: u32,
    pub running: bool,
    pub homes: Vec<Home>,
}

/// A home that went to the `TikTok` page today.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "homes/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Posted {
    pub code: String,
    pub at: Option<String>,
    pub url: Option<String>,
    pub views: Option<u32>,
}

/// A home still in today's queue: `ready`, `waiting`, `pending` or `refused`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "homes/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Queued {
    pub code: String,
    pub state: String,
    pub why: Option<String>,
}

/// Today on the `TikTok` page.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "homes/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Posts {
    pub per_day: u32,
    pub posted: Vec<Posted>,
    pub queue: Vec<Queued>,
    pub failure: Option<Queued>,
}

/// One scheduled Mkan job: `tone` is its dot (`ok`, `run`, `fail` or `none`), and the flags are the buttons it takes.
#[allow(clippy::struct_excessive_bools)]
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "homes/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub key: String,
    pub name: String,
    pub schedule: Option<String>,
    pub tone: String,
    pub why: Option<String>,
    pub paused: bool,
    pub can_run: bool,
    pub can_pause: bool,
    pub can_resume: bool,
}

/// The three parts; a part that could not be read is `None` and carries its reason.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "homes/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Board {
    pub photos: Option<Photos>,
    pub photos_error: Option<String>,
    pub posts: Option<Posts>,
    pub posts_error: Option<String>,
    pub jobs: Vec<Job>,
    pub jobs_error: Option<String>,
}
