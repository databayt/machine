use std::{sync::{LazyLock, Mutex}, time::Duration};

use tokio::sync::Notify;

use super::{config::PREEMPT_WAIT, lock, model::ReadinessError};

/// Calls `try_take` now and then every `step` until it gives something or `limit` has passed. `None` when
/// it never did.
pub(super) async fn retry_until<T>(mut try_take: impl FnMut() -> Option<T>, limit: Duration, step: Duration) -> Option<T> {
    let deadline = tokio::time::Instant::now() + limit;
    loop {
        if let Some(v) = try_take() {
            return Some(v);
        }
        if tokio::time::Instant::now() + step > deadline {
            return None;
        }
        tokio::time::sleep(step).await;
    }
}

/// The lock as the background doctor, waiting up to `limit` for the run that holds it to end.
pub(super) async fn acquire_doctor_within(limit: Duration, step: Duration) -> Option<lock::Guard> {
    retry_until(|| lock::acquire_doctor().ok(), limit, step).await
}

/// The lock for an action the person started. A background doctor is told to stop and given a moment;
/// a run the person started, the first-run setup and an agent heal are never pre-empted: those are Busy.
pub(super) async fn acquire_person() -> Result<lock::Guard, ReadinessError> {
    let busy = match lock::acquire() {
        Ok(guard) => return Ok(guard),
        Err(e) => e,
    };
    if !lock::preempt_doctor() {
        return Err(busy);
    }
    let guard = acquire_within(PREEMPT_WAIT, Duration::from_millis(100)).await.ok_or(busy)?;
    // The doctor may have ended before it saw the stop: its leftover must not stop this run.
    lock::drain_cancel().await;
    Ok(guard)
}

/// The one-run lock, waiting up to `limit` for the run that holds it to end.
pub(super) async fn acquire_within(limit: Duration, step: Duration) -> Option<lock::Guard> {
    retry_until(|| lock::acquire().ok(), limit, step).await
}

/// Who holds the one-run lock.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Holder {
    Free,
    /// A run, heal or setup: never pre-empted.
    Run,
    /// The launch doctor, in the background: a person's action may pre-empt it.
    Doctor,
}

static HOLDER: Mutex<Holder> = Mutex::new(Holder::Free);
static CANCEL: LazyLock<Notify> = LazyLock::new(Notify::new);

fn holder() -> std::sync::MutexGuard<'static, Holder> {
    HOLDER.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// Holds the one-run-at-a-time lock; dropping it frees it.
pub(super) struct Guard(());

impl Drop for Guard {
    fn drop(&mut self) {
        *holder() = Holder::Free;
    }
}

fn take(who: Holder) -> Result<Guard, ReadinessError> {
    let mut h = holder();
    if *h == Holder::Free {
        *h = who;
        Ok(Guard(()))
    } else {
        Err(ReadinessError::Busy)
    }
}

/// Takes the lock.
///
/// # Errors
/// [`ReadinessError::Busy`] while a run or a heal is going.
pub(super) fn acquire() -> Result<Guard, ReadinessError> {
    take(Holder::Run)
}

/// Takes the lock as the background doctor, so a person's action may pre-empt it.
///
/// # Errors
/// [`ReadinessError::Busy`] while anything else holds it.
pub(super) fn acquire_doctor() -> Result<Guard, ReadinessError> {
    take(Holder::Doctor)
}

/// Whether the background doctor holds the lock now.
pub(super) fn doctor_going() -> bool {
    *holder() == Holder::Doctor
}

/// Asks the run that holds the lock to stop. True when one was going.
pub(super) fn cancel() -> bool {
    let going = *holder() != Holder::Free;
    if going {
        CANCEL.notify_waiters();
    }
    going
}

/// Asks the background doctor, and only it, to stop. True when it holds the lock. `notify_one` keeps
/// a permit when the doctor is not waiting yet (its child still starting), which `notify_waiters` would lose.
pub(super) fn preempt_doctor() -> bool {
    let going = doctor_going();
    if going {
        CANCEL.notify_one();
    }
    going
}

/// Throws away a stored cancel permit, so a pre-empted doctor's leftover never stops the next run.
pub(super) async fn drain_cancel() {
    let _ = tokio::time::timeout(Duration::ZERO, CANCEL.notified()).await;
}

/// The run's own cancel handle.
pub(super) fn cancel_handle() -> &'static Notify {
    &CANCEL
}
