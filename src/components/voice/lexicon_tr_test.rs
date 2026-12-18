use super::*;
use crate::voice::{hotwords::est_tokens, namefix::tests::invented};
use std::{fmt::Write as _, sync::Mutex};

struct Said(Mutex<Vec<String>>, &'static str);

impl Transcriber for Said {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        if let Ok(mut seen) = self.0.lock() {
            seen.push(job.prompt.clone());
        }
        Ok((self.1.to_owned(), "en".to_owned()))
    }
    fn detect(&self, _pcm: &[f32]) -> Option<Tongue> {
        Some(Tongue { ar: 0.1, en: 0.8 })
    }
}

fn job(prompt: &str, draft: bool) -> Job {
    Job { pcm: vec![0.0; 160], draft, lang: None, detect: false, prompt: prompt.to_owned(), early: None, behind: std::time::Duration::ZERO }
}

#[test]
fn a_prompt_that_fits_is_untouched() {
    assert_eq!(fit_prompt("Names: a, b.", "Names: a, b. and the tail", TOTAL_EST), "Names: a, b. and the tail");
}

#[test]
fn the_tail_loses_its_oldest_words_and_the_names_stay_whole() {
    let hot = "Names and terms: hogwarts, mkan, kun.";
    let arabic: String = (0..200).fold(String::new(), |mut s, i| {
        s.push_str("كلمة");
        s.push_str(&"ب".repeat(i % 5 + 1));
        s.push(' ');
        s
    });
    let english: String = (0..200).fold(String::new(), |mut s, i| {
        let _ = write!(s, "word{i} ");
        s
    });
    for tail in [arabic, english] {
        let prompt = format!("{hot} {}", tail.trim());
        let fitted = fit_prompt(hot, &prompt, TOTAL_EST);
        assert!(est_tokens(&fitted) <= TOTAL_EST, "{}", est_tokens(&fitted));
        assert!(fitted.starts_with(hot));
        assert!(prompt.ends_with(fitted.trim_start_matches(hot).trim()), "the kept tail is the end of the tail");
        let first = fitted.trim_start_matches(hot).trim().split(' ').next().unwrap_or("");
        assert!(tail.split(' ').any(|w| w == first), "begins on a whole word: {first}");
    }
}

#[test]
fn a_tail_with_no_hotwords_is_still_cut() {
    let prompt = "x ".repeat(2000);
    assert!(est_tokens(&fit_prompt("", &prompt, TOTAL_EST)) <= TOTAL_EST);
}

#[test]
fn the_decoder_is_fed_the_fitted_prompt_and_its_text_is_corrected() {
    let inner = Arc::new(Said(Mutex::new(Vec::new()), "ask Koon and zorv about it"));
    let hot = "Names and terms: hogwarts.";
    let tr = Fixing::wrap(inner.clone(), Arc::new(invented()), hot.to_owned());
    let long = format!("{hot} {}", "alpha ".repeat(400));
    for draft in [false, true] {
        let (text, tongue) = tr.transcribe(&job(&long, draft)).unwrap();
        assert_eq!((text.as_str(), tongue.as_str()), ("ask kun and Tarvelin about it", "en"));
    }
    let seen = inner.0.lock().unwrap().clone();
    assert!(seen.iter().all(|p| est_tokens(p) <= TOTAL_EST && p.starts_with(hot)));
    // A short prompt goes through as it is.
    tr.transcribe(&job(hot, false)).unwrap();
    assert_eq!(inner.0.lock().unwrap().last().map(String::as_str), Some(hot));
}

#[test]
fn the_language_check_still_reaches_the_decoder() {
    let tr = Fixing::wrap(Arc::new(Said(Mutex::new(Vec::new()), "")), Arc::new(Lexicon::builtin()), String::new());
    assert!(tr.detect(&[0.0; 16]).is_some());
}
