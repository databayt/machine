use super::*;

// The real render needs the main dispatch queue drained (the app's event loop); `cargo test` blocks the main thread, so
// it is checked in the running app (machine#202), not here.

#[test]
fn nothing_speakable_is_empty_audio_not_an_error() {
    let speech = speak_av("```\n```", "en").expect("empty");
    assert_eq!(speech.pcm, Vec::<i16>::new());
}
