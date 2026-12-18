//! The runs the app has seen, each with what its events showed so far. In memory only: nothing of an ending is saved.

use std::sync::{Arc, LazyLock, Mutex, MutexGuard, PoisonError};

use super::{config::MAX_RUNS, fold::Fold, types::{Ending, EndingError}, undo::Edits};
use crate::{driver::Event, pack::station::now_ms};

struct Run {
    job: String,
    private: bool,
    repo: Option<String>,
    fold: Fold,
    ending: Option<Ending>,
    /// The edits, kept once the fold is taken: to show them and to put them back.
    edits: Arc<Edits>,
}

/// The runs, oldest first.
#[derive(Default)]
pub(super) struct Runs(Vec<Run>);

static RUNS: LazyLock<Mutex<Runs>> = LazyLock::new(Mutex::default);

pub(super) fn runs() -> MutexGuard<'static, Runs> {
    RUNS.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Keeps one event of run `job`. A run that turns private stays private.
pub fn note(job: &str, private: bool, repo: Option<&str>, event: &Event) {
    // Pieces of the answer come by the hundred and prove nothing.
    if !matches!(event, Event::Delta { .. }) {
        runs().push(job, private, repo, event, now_ms());
    }
}

impl Runs {
    pub(super) fn push(&mut self, job: &str, private: bool, repo: Option<&str>, event: &Event, now: u64) {
        let at = self.0.iter().position(|r| r.job == job).unwrap_or_else(|| {
            if self.0.len() >= MAX_RUNS {
                self.0.remove(0);
            }
            self.0.push(Run { job: job.to_owned(), private, repo: repo.map(str::to_owned), fold: Fold::default(), ending: None, edits: Arc::default() });
            self.0.len() - 1
        });
        self.0[at].private |= private;
        self.0[at].fold.push(event, now);
    }

    /// Takes what a run showed, to look it up without holding the lock.
    pub(super) fn take(&mut self, job: &str) -> Option<(Fold, bool)> {
        let run = self.0.iter_mut().find(|r| r.job == job)?;
        Some((std::mem::take(&mut run.fold), run.private))
    }

    pub(super) fn ended(&self, job: &str) -> Option<Ending> {
        self.0.iter().find(|r| r.job == job)?.ending.clone()
    }

    pub(super) fn keep(&mut self, job: &str, ending: &Ending, edits: Edits) {
        if let Some(run) = self.0.iter_mut().find(|r| r.job == job) {
            run.ending = Some(ending.clone());
            run.edits = Arc::new(edits);
        }
    }

    /// A run's edits and the paths its card lists.
    pub(super) fn edits(&self, job: &str) -> Result<(Arc<Edits>, Vec<String>), EndingError> {
        let run = self.0.iter().find(|r| r.job == job).ok_or(EndingError::Gone)?;
        let ending = run.ending.as_ref().ok_or(EndingError::Gone)?;
        Ok((run.edits.clone(), ending.files.iter().map(|f| f.path.clone()).collect()))
    }

    /// Claims the one undo of a run, so two presses never undo twice. Refused when its card does not offer it.
    pub(super) fn claim_undo(&mut self, job: &str) -> Result<(), EndingError> {
        let ending = self.0.iter_mut().find(|r| r.job == job).and_then(|r| r.ending.as_mut()).ok_or(EndingError::Gone)?;
        if !ending.can_undo {
            return Err(EndingError::Gone);
        }
        ending.can_undo = false;
        Ok(())
    }

    pub(super) fn undone(&mut self, job: &str, ok: bool) {
        if let Some(ending) = self.0.iter_mut().find(|r| r.job == job).and_then(|r| r.ending.as_mut()) {
            ending.undone = ok;
            ending.can_undo = !ok;
        }
    }

    /// The open item a person wants to file, with the run's repo. Refused for a private run, whatever the page says.
    pub(super) fn item(&self, job: &str, index: usize) -> Result<(String, Option<String>), EndingError> {
        let run = self.0.iter().find(|r| r.job == job).ok_or(EndingError::Gone)?;
        if run.private {
            return Err(EndingError::Private);
        }
        let ending = run.ending.as_ref().ok_or(EndingError::Gone)?;
        let item = ending.open.get(index).ok_or(EndingError::Gone)?;
        // The repo the work landed in says more than the chat's own.
        let landed = ending.proof.iter().rev().find_map(|p| p.repo.clone());
        Ok((item.text.clone(), landed.or_else(|| run.repo.clone())))
    }
}
