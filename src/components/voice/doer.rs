//! The hands of a live conversation in the app: `dive`, Kun's computer use (machine#340).

use std::sync::Arc;

use tauri::{AppHandle, Runtime};

use super::converse::doing::{Doer, News, Tell};
use crate::{
    computer::NO_ANSWER,
    dive::{self, Phase, Spoken},
};

pub(super) struct DiveDoer<R: Runtime>(pub(super) AppHandle<R>);

fn news(s: Spoken) -> News {
    match s {
        Spoken::Asks => News::Asks,
        Spoken::End(Phase::Done, t) => News::Done(t),
        Spoken::End(Phase::Declined, t) if t.ends_with(NO_ANSWER) => News::NoAnswer,
        Spoken::End(Phase::Declined, _) => News::Declined,
        Spoken::End(Phase::Failed, t) => News::Failed(t),
        Spoken::End(..) => News::Stopped,
    }
}

impl<R: Runtime> Doer for DiveDoer<R> {
    fn ready(&self) -> bool {
        dive::ready(&self.0)
    }

    fn start(&self, task: &str, tell: Tell) -> Result<(), String> {
        dive::start(&self.0, task, Arc::new(move |s| tell(news(s))))
    }

    fn stop(&self) {
        dive::stop(&self.0);
    }
}
