use std::time::Duration;

use serde_json::Value;

use super::*;

fn at(base: Instant, ms: u64) -> Instant {
    base + Duration::from_millis(ms)
}

#[test]
fn a_piece_waits_from_the_last_loud_chunk_before_the_audio_that_closed_it() {
    let base = Instant::now();
    let mut d = Data::new();
    // Speech to 1.0 s and again to 4.0 s; the first piece closed on the chunk fed at 1.6 s and answered at 3.1 s.
    d.loud = vec![at(base, 800), at(base, 900), at(base, 1_000), at(base, 3_900), at(base, 4_000)];
    d.waited(at(base, 1_600), at(base, 3_100));
    assert_eq!(d.wait, Some(2_100), "from 1.0 s, not from the later speech");
    d.waited(at(base, 4_700), at(base, 4_900));
    assert_eq!(d.wait, Some(2_100), "the worst one stays");
    let mut none = Data::new();
    none.waited(at(base, 100), at(base, 400));
    assert_eq!(none.wait, Some(300), "no loud chunk known: from the moment the piece was handed over");
}

#[test]
fn a_chunk_is_loud_by_the_gate_or_else_by_its_level() {
    let quiet = vec![0.001; 1_600];
    let loud = vec![0.3; 1_600];
    assert!(is_loud(&quiet, &[Mark::Noise, Mark::Speech]));
    assert!(!is_loud(&loud, &[Mark::Noise, Mark::Noise]), "the gate said noise");
    assert!(is_loud(&loud, &[Mark::Unjudged, Mark::Unjudged]));
    assert!(!is_loud(&quiet, &[]));
}

#[test]
fn the_summary_counts_each_decode_kind_with_p50_and_max_and_attaches_to_text_and_json() {
    let mut d = Data::new();
    d.early = vec![200, 100, 900];
    d.fin = vec![300];
    d.lang = vec![50, 70];
    d.lag = 640;
    d.wait = Some(1_250);
    let s = summarize(&d);
    assert_eq!((s.early.n, s.early.p50, s.early.max), (3, Some(200), Some(900)));
    assert_eq!((s.fin.n, s.language_checks.max, s.worst_lag_ms, s.worst_wait_ms), (1, Some(70), 640, Some(1_250)));
    let text = render(&s);
    assert!(text.contains("worst listener lag      640 ms") && text.contains("worst transcript wait   1250 ms"), "{text}");
    assert!(text.lines().any(|l| l.contains("early") && l.contains("p50 200 ms") && l.contains("max 900 ms")), "{text}");
    let v: Value = serde_json::to_value(&s).unwrap();
    assert_eq!((v["final"]["n"].clone(), v["worst_lag_ms"].clone()), (1.into(), 640.into()));
}

/// Answers every job after `nap`.
struct Nap(Duration);

impl Transcriber for Nap {
    fn transcribe(&self, _: &Job) -> Result<(String, String), VoiceError> {
        std::thread::sleep(self.0);
        Ok(("words".into(), "en".into()))
    }
}

fn job(early: Option<u64>, draft: bool, behind: Duration) -> Job {
    Job { pcm: vec![0.0; 16_000], draft, lang: None, detect: false, prompt: String::new(), early, behind }
}

#[test]
fn the_probes_time_each_kind_of_decode_and_keep_the_worst_lag_and_drafts_are_ignored() {
    enable();
    let before = {
        let d = data();
        (d.early.len(), d.fin.len())
    };
    let below = Probe::wrap(Arc::new(Nap(Duration::from_millis(20))), false);
    let above = Probe::wrap(Arc::clone(&below), true);
    above.transcribe(&job(Some(1), false, Duration::from_millis(900))).unwrap();
    above.transcribe(&job(None, false, Duration::from_millis(400))).unwrap();
    above.transcribe(&job(None, true, Duration::from_secs(60))).unwrap();
    let d = data();
    assert_eq!((d.early.len() - before.0, d.fin.len() - before.1), (1, 1));
    assert!(d.early.last().is_some_and(|ms| *ms >= 20) && d.lag >= 900 && d.lag < 60_000, "lag {}", d.lag);
    assert!(d.wait.is_some());
    drop(d);
    assert!(attach("report".into(), false).contains("paced:"));
    assert_eq!(attach("not json".into(), true), "not json");
}
