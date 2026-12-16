//! The person, for tests.

use std::sync::{Mutex, PoisonError};

use super::approver::{Approver, Ask, Pending};

/// An approver that answers as told and remembers what it was asked.
pub(super) struct Scripted {
    pub(super) allow: Mutex<bool>,
    pub(super) asked: Mutex<Vec<Ask>>,
}

impl Scripted {
    pub(super) fn new(allow: bool) -> Self {
        Self { allow: Mutex::new(allow), asked: Mutex::new(Vec::new()) }
    }
}

impl Approver for Scripted {
    fn decide(&self, ask: Ask) -> Pending<'_> {
        self.asked.lock().unwrap_or_else(PoisonError::into_inner).push(ask);
        let allow = *self.allow.lock().unwrap_or_else(PoisonError::into_inner);
        Box::pin(async move { if allow { Ok(()) } else { Err("the person said no".to_owned()) } })
    }
}

/// Lets Kun use any app it asks for, and answers every action with `actions`.
pub(super) struct OnlyApps {
    pub(super) actions: bool,
}

impl Approver for OnlyApps {
    fn decide(&self, ask: Ask) -> Pending<'_> {
        let yes = self.actions || matches!(ask, Ask::Access { .. });
        Box::pin(async move { if yes { Ok(()) } else { Err("the person said no".to_owned()) } })
    }
}
