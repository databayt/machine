use std::sync::atomic::AtomicUsize;

use super::*;

/// The loop on a paused clock: how many wakes ran after `secs` seconds, the conversation ended at `ends_at` if given.
async fn wakes_after(secs: u64, ends_at: Option<u64>) -> usize {
    let active = Arc::new(AtomicU32::new(7));
    let count = Arc::new(AtomicUsize::new(0));
    let (seen, flag) = (count.clone(), active.clone());
    let task = tokio::spawn(run(7, flag, Duration::from_mins(2), Duration::from_secs(1), move || {
        seen.fetch_add(1, Ordering::Relaxed);
        async {}
    }));
    if let Some(end) = ends_at {
        tokio::time::sleep(Duration::from_secs(end)).await;
        active.store(8, Ordering::Release);
        tokio::time::sleep(Duration::from_secs(secs.saturating_sub(end))).await;
        // The loop has left: it looked within a second of the change.
        assert!(task.is_finished());
    } else {
        tokio::time::sleep(Duration::from_secs(secs)).await;
        task.abort();
    }
    count.load(Ordering::Relaxed)
}

#[tokio::test(start_paused = true)]
async fn a_conversation_wakes_kun_at_once() {
    assert_eq!(wakes_after(1, None).await, 1);
}

#[tokio::test(start_paused = true)]
async fn and_again_each_period_while_it_is_open() {
    assert_eq!(wakes_after(119, None).await, 1);
    assert_eq!(wakes_after(125, None).await, 2);
    assert_eq!(wakes_after(365, None).await, 4);
}

#[tokio::test(start_paused = true)]
async fn a_conversation_that_ended_wakes_nothing_more() {
    assert_eq!(wakes_after(600, Some(30)).await, 1);
}

#[tokio::test(start_paused = true)]
async fn a_conversation_that_is_not_the_live_one_never_wakes() {
    let active = Arc::new(AtomicU32::new(9));
    let count = Arc::new(AtomicUsize::new(0));
    let seen = count.clone();
    run(7, active, Duration::from_mins(2), Duration::from_secs(1), move || {
        seen.fetch_add(1, Ordering::Relaxed);
        async {}
    })
    .await;
    assert_eq!(count.load(Ordering::Relaxed), 0);
}

#[test]
fn a_conversation_opens_with_two_waves_and_keeps_up_with_one() {
    // Measured: the second wave still met a cold instance or two, the requests after it none.
    assert_eq!((waves(true), waves(false)), (2, 1));
}

#[test]
fn a_wave_is_a_handful_of_requests() {
    // Fewer leaves instances cold (eight did); many more is noise on a team's link.
    assert!((8..=16).contains(&WAVE));
}
