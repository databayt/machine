//! The speaker model as `ear_who.rs` loads it: lazily, on the worker thread, and only when its file is on disk.

use super::{
    learn::Voice,
    print::{self, Printer},
    who::{Embed, Found, Loader},
};

struct Real(Printer);

impl Embed for Real {
    fn embed(&self, pcm: &[f32]) -> Option<Voice> {
        Voice::from_slice(self.0.print(pcm)?.as_slice())
    }
}

/// Looks for the model: `Missing` while it is not downloaded, `Broken` when it will not load.
#[must_use]
pub fn loader() -> Loader {
    Box::new(|| {
        if !print::ready() {
            return Found::Missing;
        }
        if let Ok(p) = Printer::load(&print::path()) {
            return Found::Ready(Box::new(Real(p)));
        }
        tracing::warn!("voice id: the speaker model would not load");
        Found::Broken
    })
}

#[cfg(test)]
#[path = "ear_who_real_test.rs"]
mod tests;
