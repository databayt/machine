use std::path::PathBuf;

use super::bus;
use crate::driver::Event;

/// What asks a seat: the web feature's door in the app, a stand-in in tests.
pub(super) trait Asker: Send + Sync + 'static {
    fn ask(&self, seat: &str, prompt: &str) -> impl std::future::Future<Output = Vec<Event>> + Send;
}

#[derive(Clone, Copy)]
pub(super) struct WebAsker;

impl bus::Runner for WebAsker {
    fn available(&self, kind: crate::driver::DriverKind) -> bool {
        bus::Hands.available(kind)
    }

    fn blocked(&self, kind: crate::driver::DriverKind) -> Option<String> {
        bus::Hands.blocked(kind)
    }

    fn image_blocked(&self, seat: &str) -> Option<String> {
        bus::Hands.image_blocked(seat)
    }

    fn images_ready(&self) -> bool {
        bus::Hands.images_ready()
    }

    fn image_root(&self) -> Option<PathBuf> {
        bus::Hands.image_root()
    }

    fn agent(&self, job: &crate::driver::Job) -> impl std::future::Future<Output = Vec<Event>> + Send {
        bus::Hands.agent(job)
    }

    fn image(&self, job: &bus::ImageJob) -> impl std::future::Future<Output = bus::ImageOutcome> + Send {
        bus::Hands.image(job)
    }
}

impl Asker for WebAsker {
    async fn ask(&self, seat: &str, prompt: &str) -> Vec<Event> {
        let mut events = Vec::new();
        crate::brainstorm::run_seat(seat, prompt, |e| events.push(e)).await;
        events
    }
}
