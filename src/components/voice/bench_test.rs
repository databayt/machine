//! The dictation bench: real whisper over real clips, no IPC and no window.
//!
//! Clips live in `$KUN_VOICE_BENCH` (default `~/.kun/voice-bench/`): `name.wav` (16 kHz mono 16-bit)
//! with `name.txt`, the words that were said. A name starting with `ar` or `en` is the page's
//! language hint for that clip; any other name is auto. Not committed: they are one person's voice.
//!
//! ```text
//! cargo test voice_bench -- --ignored --nocapture --test-threads=1
//! ```
//! `voice_bench_decode`: for each model on disk (base, small, turbo), cold and warm context load, the
//! first decode (the GPU's warm-up), then per clip WER and decode ms. `voice_bench_stream`: each clip
//! fed to a streaming session at real time (`KUN_VOICE_BENCH_PACE`, default 1; 0 = as fast as it goes),
//! finals on `KUN_VOICE_BENCH_FINAL` (default `small`, else `base`), drafts on `base`; reports the
//! time from stop to `Closed`, the pieces and the WER of the joined finals.

#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]

use std::{
    path::{Path, PathBuf},
    sync::{Arc, Mutex, atomic::AtomicU32},
    time::{Duration, Instant},
};

use super::{
    Model, audio::pad_for_whisper, engine, model,
    session::{self, SessionConfig, WhisperTranscriber},
    types::SessionEvent,
};

// ───────────── word error rate ─────────────

/// Lowercase words with punctuation gone and Arabic diacritics dropped (they are not part of a spelling here).
fn words(text: &str) -> Vec<String> {
    let kept: String = text
        .chars()
        .filter(|c| !matches!(*c, '\u{064B}'..='\u{065F}' | '\u{0670}' | '\u{0640}'))
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect();
    kept.to_lowercase().split_whitespace().map(str::to_owned).collect()
}

/// Word-level edit distance and the length of the reference.
fn word_errors(reference: &str, hypothesis: &str) -> (usize, usize) {
    let (r, h) = (words(reference), words(hypothesis));
    let mut row: Vec<usize> = (0..=h.len()).collect();
    for (i, rw) in r.iter().enumerate() {
        let mut diag = row[0];
        row[0] = i + 1;
        for (j, hw) in h.iter().enumerate() {
            let up = row[j + 1];
            row[j + 1] = (diag + usize::from(rw != hw)).min(up + 1).min(row[j] + 1);
            diag = up;
        }
    }
    (row[h.len()], r.len())
}

#[allow(clippy::cast_precision_loss)]
fn wer(errors: usize, reference_words: usize) -> f64 {
    errors as f64 / reference_words.max(1) as f64
}

#[test]
fn wer_counts_substitutions_insertions_and_deletions() {
    assert_eq!(word_errors("a b c", "a b c"), (0, 3));
    assert_eq!(word_errors("a b c", "a x c"), (1, 3));
    assert_eq!(word_errors("a b c", "a c"), (1, 3));
    assert_eq!(word_errors("a b c", "a b x c"), (1, 3));
    assert_eq!(word_errors("a b c", ""), (3, 3));
    assert_eq!(word_errors("", "a b"), (2, 0));
    assert!((wer(1, 4) - 0.25).abs() < 1e-9 && wer(2, 0) > 1.0);
}

#[test]
fn wer_ignores_case_punctuation_and_arabic_marks() {
    assert_eq!(word_errors("Open the Sales, report!", "open the sales report"), (0, 4));
    assert_eq!(word_errors("افتح قسم المبيعات.", "افتح، قسم المبيعات"), (0, 3));
    assert_eq!(word_errors("مَرْحَبًا بكم", "مرحبا بكم"), (0, 2));
}

// ───────────── clips ─────────────

struct Clip {
    name: String,
    hint: Option<&'static str>,
    pcm: Vec<f32>,
    reference: String,
}

/// 16 kHz mono 16-bit PCM from a RIFF/WAVE file.
fn read_wav(path: &Path) -> Result<Vec<f32>, String> {
    let b = std::fs::read(path).map_err(|e| e.to_string())?;
    if b.len() < 12 || &b[..4] != b"RIFF" || &b[8..12] != b"WAVE" {
        return Err("not a RIFF/WAVE file".into());
    }
    let (mut at, mut fmt_ok, mut data) = (12, false, None);
    while at + 8 <= b.len() {
        let size = u32::from_le_bytes([b[at + 4], b[at + 5], b[at + 6], b[at + 7]]) as usize;
        let body = &b[at + 8..(at + 8 + size).min(b.len())];
        match &b[at..at + 4] {
            b"fmt " if body.len() >= 16 => {
                let u16_at = |i: usize| u16::from_le_bytes([body[i], body[i + 1]]);
                let rate = u32::from_le_bytes([body[4], body[5], body[6], body[7]]);
                fmt_ok = u16_at(0) == 1 && u16_at(2) == 1 && rate == 16_000 && u16_at(14) == 16;
            }
            b"data" => data = Some(body),
            _ => {}
        }
        at += 8 + size + (size & 1);
    }
    let data = data.ok_or("no data chunk")?;
    if !fmt_ok {
        return Err("needs 16 kHz mono 16-bit PCM".into());
    }
    Ok(data.as_chunks::<2>().0.iter().map(|c| f32::from(i16::from_le_bytes(*c)) / 32_768.0).collect())
}

fn bench_dir() -> PathBuf {
    match std::env::var_os("KUN_VOICE_BENCH") {
        Some(v) if !v.is_empty() => PathBuf::from(v),
        _ => dirs::home_dir().unwrap_or_default().join(".kun/voice-bench"),
    }
}

fn load_clips() -> Vec<Clip> {
    let dir = bench_dir();
    let mut wavs: Vec<PathBuf> = std::fs::read_dir(&dir)
        .unwrap_or_else(|e| panic!("{}: {e}", dir.display()))
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == "wav"))
        .collect();
    wavs.sort();
    let clips: Vec<Clip> = wavs
        .iter()
        .filter_map(|wav| {
            let name = wav.file_stem()?.to_string_lossy().into_owned();
            let reference = std::fs::read_to_string(wav.with_extension("txt")).ok()?;
            let pcm = read_wav(wav).map_err(|e| eprintln!("skip {name}: {e}")).ok()?;
            let hint = if name.starts_with("ar") { Some("ar") } else if name.starts_with("en") { Some("en") } else { None };
            Some(Clip { name, hint, pcm, reference })
        })
        .collect();
    assert!(!clips.is_empty(), "no clips (name.wav + name.txt) in {}", dir.display());
    clips
}

fn ready_models() -> Vec<(Model, PathBuf)> {
    Model::ALL
        .iter()
        .map(|&m| (m, model::model_path(m)))
        .filter(|(m, p)| {
            let ok = model::is_ready(p, *m);
            if !ok {
                println!("model {:<5} not on disk, skipped", m.id());
            }
            ok
        })
        .collect()
}

fn ms(d: Duration) -> f64 {
    d.as_secs_f64() * 1000.0
}

// ───────────── the benches ─────────────

#[test]
#[ignore = "needs models and clips on this computer"]
fn voice_bench_decode() {
    let clips = load_clips();
    println!("\n{} clips from {}", clips.len(), bench_dir().display());
    for (m, path) in ready_models() {
        engine::evict_all();
        let t = Instant::now();
        engine::warm(&path).expect("load");
        let cold = ms(t.elapsed());
        let t = Instant::now();
        engine::warm(&path).expect("reload");
        let warm = ms(t.elapsed());
        // The first decode on a GPU pays for compiling its kernels; keep it out of the clips' numbers.
        let t = Instant::now();
        engine::run_blocking(&path, &pad_for_whisper(vec![0.0; 16_000]), Some("en"), "", true).expect("first decode");
        println!("\n== {} == context load: cold {cold:.0} ms, warm {warm:.1} ms; first decode {:.0} ms", m.id(), ms(t.elapsed()));
        println!("{:<12} {:>6} {:>7} {:>9} {:>6}  text", "clip", "secs", "WER", "decode ms", "x rt");
        let (mut errors, mut total, mut decode, mut audio) = (0, 0, 0.0, 0.0);
        for c in &clips {
            let secs = c.pcm.len() as f64 / 16_000.0;
            let t = Instant::now();
            let (text, _) = engine::run_blocking(&path, &pad_for_whisper(c.pcm.clone()), c.hint, "", false).expect("decode");
            let took = ms(t.elapsed());
            let (e, n) = word_errors(&c.reference, &text);
            println!("{:<12} {secs:>6.1} {:>6.0}% {took:>9.0} {:>6.2}  {text}", c.name, wer(e, n) * 100.0, took / 1000.0 / secs);
            (errors, total, decode, audio) = (errors + e, total + n, decode + took, audio + secs);
        }
        println!("{:<12} {audio:>6.1} {:>6.0}% {decode:>9.0} {:>6.2}  (WER over all words)", "TOTAL", wer(errors, total) * 100.0, decode / 1000.0 / audio);
    }
    // Two slots: a draft and a final model stay loaded, so alternating costs nothing after the first load.
    let ready = ready_models();
    if let [(_, a), (_, b), ..] = ready.as_slice() {
        engine::evict_all();
        let t = Instant::now();
        for p in [a, b, a, b, a, b] {
            engine::warm(p).expect("load");
        }
        println!("\nalternating {} and {} six times from cold: {:.0} ms in all", a.display(), b.display(), ms(t.elapsed()));
    }
    // ggml's Metal device asserts at process exit while a context is still alive.
    engine::evict_all();
}

fn pace() -> f64 {
    std::env::var("KUN_VOICE_BENCH_PACE").ok().and_then(|v| v.parse().ok()).unwrap_or(1.0)
}

#[test]
#[ignore = "needs models and clips on this computer"]
fn voice_bench_stream() {
    let clips = load_clips();
    let ready = ready_models();
    let find = |id: &str| ready.iter().find(|(m, _)| m.id() == id).map(|(_, p)| p.clone());
    let want = std::env::var("KUN_VOICE_BENCH_FINAL").unwrap_or_else(|_| "small".into());
    let final_model = find(&want).or_else(|| find("base")).expect("a final model on disk");
    let draft_model = find("base");
    for p in std::iter::once(&final_model).chain(draft_model.as_ref()) {
        engine::warm(p).expect("load");
    }
    println!("\nstream: final {}, draft {}, pace x{}", final_model.display(), draft_model.as_ref().map_or("none".into(), |p| p.display().to_string()), pace());
    println!("{:<12} {:>6} {:>7} {:>7} {:>8} {:>13}  text", "clip", "secs", "WER", "pieces", "interims", "stop->closed");
    let tr = Arc::new(WhisperTranscriber { final_model, draft_model: draft_model.clone() });
    let (mut errors, mut total, mut stops) = (0, 0, Vec::new());
    for (n, c) in clips.iter().enumerate() {
        let events = Arc::new(Mutex::new(Vec::<SessionEvent>::new()));
        let closed = Arc::new(Mutex::new(None::<Instant>));
        let (store, at) = (Arc::clone(&events), Arc::clone(&closed));
        let sink: session::Sink = Arc::new(move |e| {
            if matches!(e, SessionEvent::Closed { .. }) {
                *at.lock().unwrap() = Some(Instant::now());
            }
            store.lock().unwrap().push(e);
        });
        let id = u32::try_from(n + 1).unwrap();
        let mut cfg = SessionConfig::new(id, Arc::new(AtomicU32::new(id)), c.hint.map(str::to_owned), String::new());
        cfg.interims = draft_model.is_some();
        let h = session::spawn(cfg, tr.clone(), sink);
        for chunk in c.pcm.chunks(1600) {
            h.feed(chunk.to_vec());
            if pace() > 0.0 {
                std::thread::sleep(Duration::from_secs_f64(0.1 / pace()));
            }
        }
        let stopped = Instant::now();
        h.stop();
        let deadline = Instant::now() + Duration::from_secs(60);
        while closed.lock().unwrap().is_none() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(5));
        }
        let stop_ms = closed.lock().unwrap().map_or(f64::NAN, |t| ms(t - stopped));
        let ev = events.lock().unwrap();
        let finals: Vec<&str> = ev.iter().filter_map(|e| if let SessionEvent::Final { text, .. } = e { Some(text.as_str()) } else { None }).collect();
        let interims = ev.iter().filter(|e| matches!(e, SessionEvent::Interim { .. })).count();
        let text = finals.join(" ");
        let (e, w) = word_errors(&c.reference, &text);
        println!("{:<12} {:>6.1} {:>6.0}% {:>7} {interims:>8} {stop_ms:>10.0} ms  {text}", c.name, c.pcm.len() as f64 / 16_000.0, wer(e, w) * 100.0, finals.len());
        (errors, total) = (errors + e, total + w);
        stops.push(stop_ms);
        for e in ev.iter() {
            if let SessionEvent::Error { msg, .. } = e {
                println!("  error: {msg}");
            }
        }
    }
    stops.sort_by(f64::total_cmp);
    engine::evict_all();
    println!("{:<12} WER {:.0}%   stop->closed: median {:.0} ms, worst {:.0} ms", "TOTAL", wer(errors, total) * 100.0, stops[stops.len() / 2], stops[stops.len() - 1]);
}
