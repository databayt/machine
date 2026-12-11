use super::awake::Gate;

#[test]
fn the_first_turn_takes_the_hold_and_the_last_releases_it() {
    let mut g: Gate<u8> = Gate::new();
    let (mut started, mut stopped) = (0, 0);
    g.acquire(|| { started += 1; Some(1) });
    g.acquire(|| { started += 1; Some(2) });
    assert_eq!((started, g.held(), g.holding()), (1, 2, true));
    g.release(|_| stopped += 1);
    assert_eq!((stopped, g.holding()), (0, true));
    g.release(|_| stopped += 1);
    assert_eq!((stopped, g.held(), g.holding()), (1, 0, false));
}

#[test]
fn an_extra_release_never_underflows_and_a_failed_start_retries() {
    let mut g: Gate<u8> = Gate::new();
    g.release(|_| panic!("nothing to stop"));
    assert_eq!(g.held(), 0);
    g.acquire(|| None);
    assert!(!g.holding());
    g.acquire(|| Some(7));
    assert!(g.holding());
}

#[test]
fn the_real_guard_counts_and_drops() {
    let a = super::awake();
    let b = super::awake();
    assert!(super::awake::state().0 >= 2);
    drop(a);
    drop(b);
}
