use super::*;

const RATE: u32 = 16_000;

/// `ms` of a tone at `db` dBFS.
#[allow(clippy::cast_precision_loss)]
fn tone(ms: usize, db: f32) -> Vec<f32> {
    let peak = 10_f32.powf(db / 20.0) * std::f32::consts::SQRT_2;
    (0..RATE as usize * ms / 1000).map(|i| peak * (i as f32 * 0.2).sin()).collect()
}

fn clip(parts: &[(usize, f32)]) -> Vec<f32> {
    parts.iter().flat_map(|(ms, db)| tone(*ms, *db)).collect()
}

fn heard(text: &str) -> Transcript {
    Transcript { text: text.into(), language: "en".into(), millis: 400, early: false }
}

fn ms(n: usize) -> usize {
    RATE as usize * n / 1000
}

#[test]
fn quiet_after_the_offer_is_quiet() {
    let pcm = clip(&[(800, -20.0), (700, -65.0)]);
    assert!(only_quiet_after(&pcm, ms(1050), RATE));
}

#[test]
fn the_hum_of_a_room_is_quiet() {
    let pcm = clip(&[(300, -45.0), (800, -20.0), (700, -44.0)]);
    assert!(only_quiet_after(&pcm, ms(1350), RATE));
}

#[test]
fn a_soft_last_word_is_not_quiet() {
    let pcm = clip(&[(800, -20.0), (400, -65.0), (200, -42.0), (100, -65.0)]);
    assert!(!only_quiet_after(&pcm, ms(1050), RATE));
}

#[test]
fn a_word_cut_by_the_release_is_not_quiet() {
    let pcm = clip(&[(800, -20.0), (400, -65.0), (10, -25.0)]);
    assert!(!only_quiet_after(&pcm, ms(1050), RATE));
}

#[test]
fn speech_with_no_pause_never_sets_the_limit() {
    let pcm = clip(&[(1500, -24.0)]);
    assert!(!only_quiet_after(&pcm, ms(1000), RATE));
}

#[test]
fn an_offer_longer_than_the_clip_is_refused() {
    assert!(!only_quiet_after(&clip(&[(500, -65.0)]), ms(900), RATE));
}

#[tokio::test]
async fn the_early_text_stands_once_and_only_for_its_own_dictation() {
    let pcm = clip(&[(800, -20.0), (700, -65.0)]);
    let early = Early::new();
    early.offer("a", ms(1050)).send_replace(Some(heard("open the door")));
    let got = early.take("a", &pcm, RATE).await.expect("used");
    assert!(got.early && got.text == "open the door");
    assert_eq!(early.take("a", &pcm, RATE).await, None, "taken once");
    early.offer("a", ms(1050)).send_replace(Some(heard("open the door")));
    assert_eq!(early.take("b", &pcm, RATE).await, None, "another dictation");
}

#[tokio::test]
async fn the_release_waits_for_a_decode_still_running() {
    let pcm = clip(&[(800, -20.0), (700, -65.0)]);
    let early = Early::new();
    let tx = early.offer("a", ms(1050));
    let (got, ()) = tokio::join!(early.take("a", &pcm, RATE), async {
        tokio::task::yield_now().await;
        tx.send_replace(Some(heard("late")));
    });
    assert_eq!(got.map(|t| t.text).as_deref(), Some("late"));
}

#[tokio::test]
async fn a_failed_or_empty_early_decode_leaves_the_whole_clip() {
    let pcm = clip(&[(800, -20.0), (700, -65.0)]);
    let early = Early::new();
    drop(early.offer("a", ms(1050)));
    assert_eq!(early.take("a", &pcm, RATE).await, None);
    early.offer("a", ms(1050)).send_replace(Some(heard("")));
    assert_eq!(early.take("a", &pcm, RATE).await, None);
}
