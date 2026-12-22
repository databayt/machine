//! production — the video line's state for the strip above the chat composer.
//!
//! Three read-only commands, all with no shell:
//! - `production_list(repo)` runs `node <produce.mjs> list --json --repo <repo>` and answers the films, newest first;
//! - `production_status(id)` runs `produce.mjs status <id> --json` and reads the project's
//!   `shot-list.json` and `asset-manifest.json` beside it, handing the raw JSON to the UI (the pure
//!   parsers in `pure.ts` own the shape, so a field kun adds never breaks the strip);
//! - `production_brand(identity)` reads `<kun>/content/media/brand-kit.json` → `production.<identity>`
//!   once, caches it and answers the kit as the screen draws it.
//!
//! `production_network()` runs kun's `video-network.mjs --json` (the line as one graph) and `production_tools()` its
//! `video-tools.mjs list --json` (which paid tools are set up); the Network tab lights the graph from them.
//!
//! `production_queue(repo)` answers the Queue tab's rows (the gates waiting on a person from `video-jobs.mjs gates`, then the
//! films whose next stage is open) and `production_ready()` the Tools tab's checks (`produce readiness --json`).
//!
//! `production_exist(paths)` marks missing assets. `production_thumb(path)` returns a small image as a data URL for the Scenes tab: the media
//! library uses CDN links, and the asset protocol would open a webview scope over the whole disk, so
//! local thumbnails go through this one checked command instead (image files under the home folder,
//! 1.5 MB at most).

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

mod actions;
mod assets;
mod brand;
mod config;
mod films;
mod ledger;
mod list;
mod mirror;
mod mirror_push;
mod network;
mod now;
mod plan;
mod produce;
mod queue;
mod ready;
mod types;

pub use crate::pack::station::{STAGE_KEYS, valid_film_id};
pub use assets::{base64, brand_in, exist_in, thumb_of};
pub use brand::{Brand, BrandColor, BrandFont, font_name, parse_brand};
pub use films::status_in;
pub use ledger::{Ledger, load};
pub use list::{FilmSummary, parse_list, slug_of};
pub use mirror_push::push as push_mirror;
pub use network::{ToolReady, check_graph, parse_tools};
pub use now::build as now_note;
pub use plan::{check_plan, check_spec, lock_args, plan_path, spec_path};
pub use produce::{json_of, list_args, run_kun_script, status_args};
pub use queue::{QueueRow, gate_rows, queue_rows};
pub use ready::{ReadyRow, parse_readiness};
pub use types::ProductionError;

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("production")
        .invoke_handler(actions::handler())
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "network_test.rs"]
mod network_tests;

#[cfg(test)]
#[path = "queue_test.rs"]
mod queue_tests;
