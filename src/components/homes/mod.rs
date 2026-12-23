//! homes — Mkan's pipelines on the gear: home photos made from videos, the `TikTok` page's day, and the scheduled Mkan jobs.
//!
//! Both commands run kun's `mkan.mjs` with no shell and no AI. `homes_list()` reads the three parts into a [`Board`]
//! (a part kun could not read carries its reason, the others still show). `homes_act(verb, target)` starts photos for
//! one home or the next batch, undoes a home, posts today's homes, or runs, pauses and resumes a Mkan job.

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

mod actions;
mod queries;
mod types;
mod validation;

pub use queries::board;
pub use types::{Board, Home, Job, Photos, Posted, Posts, Queued};
pub use validation::act_args;

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("homes")
        .invoke_handler(actions::handler())
        .build()
}

#[cfg(test)]
#[path = "queries_test.rs"]
mod queries_tests;
#[cfg(test)]
#[path = "validation_test.rs"]
mod validation_tests;
