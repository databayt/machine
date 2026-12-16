use std::time::{Duration, Instant};

use super::{Halt, pause, stopped};

#[test]
fn a_thread_reads_only_the_flag_of_the_run_it_works_for() {
    let (a, b) = (Halt::default(), Halt::default());
    a.stop();
    assert!(!stopped(), "outside a run nothing is stopped");
    a.scope(|| {
        assert!(stopped());
        b.scope(|| assert!(!stopped()));
        assert!(stopped(), "the outer run's flag is back");
    });
    assert!(!stopped());
}

#[test]
fn a_panic_does_not_leave_the_flag_on_the_thread() {
    let a = Halt::default();
    a.stop();
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| a.scope(|| panic!("the OS call failed"))));
    assert!(r.is_err());
    assert!(!stopped());
}

#[test]
fn a_long_pause_ends_when_the_run_is_stopped() {
    let h = Halt::default();
    let other = h.clone();
    let t = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(30));
        other.stop();
    });
    let start = Instant::now();
    h.scope(|| pause(Duration::from_secs(20)));
    t.join().unwrap();
    assert!(start.elapsed() < Duration::from_secs(5), "{:?}", start.elapsed());
}
