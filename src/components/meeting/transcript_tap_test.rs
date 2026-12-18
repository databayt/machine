use super::*;

fn job(secs: usize, behind: Duration) -> Job {
    Job {
        pcm: vec![0.0; secs * 16_000],
        draft: false,
        lang: None,
        detect: false,
        prompt: String::new(),
        early: None,
        behind,
    }
}

#[test]
fn speech_began_before_its_audio_and_before_the_wait_for_the_model() {
    let now = Instant::now() + Duration::from_mins(1);
    assert_eq!(
        began(&job(3, Duration::ZERO), now),
        now.checked_sub(Duration::from_secs(3)).unwrap()
    );
    assert_eq!(
        began(&job(3, Duration::from_secs(10)), now),
        now.checked_sub(Duration::from_secs(13)).unwrap()
    );
}
