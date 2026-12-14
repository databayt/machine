use std::time::Instant;

use super::*;

fn show(infos: &[tts::VoiceInfo]) {
    let list: Vec<String> = infos.iter().map(|i| format!("{} [{}] q{}", i.name, i.locale, i.quality)).collect();
    eprintln!("windows voices: {}", list.join(", "));
}

#[test]
fn an_installed_english_voice_renders_a_sentence() {
    let infos = voice_infos();
    show(&infos);
    if tts::pick_voice(&infos, "en").is_none() {
        eprintln!("SKIPPED: no English voice is installed on this computer");
        return;
    }
    let started = Instant::now();
    let speech = WinSpeaker.speak("Hello, this is Kun.", "en").expect("an English voice renders");
    eprintln!("windows speech: {} samples at {} Hz in {} ms", speech.pcm.len(), speech.sample_rate, started.elapsed().as_millis());
    assert!(speech.sample_rate >= 8_000, "rate {}", speech.sample_rate);
    assert!(speech.pcm.len() > speech.sample_rate as usize / 4, "more than a quarter second of samples: {}", speech.pcm.len());
    assert!(speech.pcm.iter().any(|s| s.abs() > 500), "not silence");
}

#[test]
fn a_sentence_with_nothing_to_say_is_empty() {
    let speech = WinSpeaker.speak("```\ncode\n```", "en").expect("an empty sentence is not an error");
    assert!(speech.pcm.is_empty(), "{} samples", speech.pcm.len());
}

#[test]
fn a_language_with_no_voice_is_refused_or_spoken() {
    let infos = voice_infos();
    let said = WinSpeaker.speak("مرحبا", "ar");
    if tts::pick_voice(&infos, "ar").is_none() {
        assert!(said.is_err(), "no Arabic voice: the sentence must stay text, not be read by another language's voice");
    } else {
        let speech = said.expect("an Arabic voice renders");
        assert!(!speech.pcm.is_empty(), "no samples");
    }
}
