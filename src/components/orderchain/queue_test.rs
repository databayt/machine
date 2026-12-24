use std::{collections::HashMap, fs, time::Instant};

use super::queue::{keep, pass, tickets};

#[test]
fn the_oldest_ticket_comes_first_and_a_strange_file_is_passed_over() {
    let dir = tempfile::tempdir().unwrap();
    let put = |name: &str, text: &str| fs::write(dir.path().join(name), text).unwrap();
    put("20260102-1-copy.json", r#"{"run":"20260102-1-copy","door":"issue"}"#);
    put("20260101-1-story.json", r#"{"run":"20260101-1-story"}"#);
    put("20260101-2-copy.json", r#"{"run":"20260101-3-copy"}"#);
    put("20260101-4-copy.json.next", r#"{"run":"20260101-4-copy"}"#);
    put("20260101-5-copy.json", "not json");
    put("lock", "");
    assert_eq!(tickets(dir.path()), ["20260101-1-story", "20260102-1-copy"]);
    assert!(tickets(&dir.path().join("none")).is_empty());
}

#[test]
fn a_run_that_was_held_up_waits_and_is_given_up_in_the_end() {
    let (mut held, now) = (HashMap::new(), Instant::now());
    // It needs a person, or was stopped by one: nothing more to do.
    assert!(!keep(&mut held, "1", None, now));
    let tries = (0..6).map(|_| keep(&mut held, "1", Some("limit:"), now)).collect::<Vec<_>>();
    assert_eq!(tries, [true, true, true, true, true, false]);
    assert!(held.is_empty());
}

/// The oldest ticket in `LOOP_QUEUE`, on the real clone and the person's own Claude plan, in a rehearsal's folders.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "asks real models; run by hand with SAJIYAH_LOOP_DIR and LOOP_QUEUE"]
async fn a_real_ticket() {
    assert!(std::env::var_os("SAJIYAH_LOOP_DIR").is_some(), "give the rehearsal a folder of its own");
    let dir = std::path::PathBuf::from(std::env::var("LOOP_QUEUE").unwrap());
    let before = tickets(&dir);
    pass(&dir).await;
    println!("before {before:?}, after {:?}, now {:?}", tickets(&dir), super::drive::now());
    assert_eq!(tickets(&dir).len() + 1, before.len());
}
