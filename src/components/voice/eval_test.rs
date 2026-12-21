#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]

use std::{fs, path::PathBuf};

use super::{
    clips::{Skip, discover, load_names, parse_wav, resolve_dir, wav_bytes},
    report::{ClipScore, Header, Report, Warmup, Who, names_blocks, refused_list, render_json, render_text, rows},
    run::{local_engine, parse_opts, window_secs},
    *,
};
use crate::{
    pack::DataClass,
    voice::engine::{EngineSetting, VoiceConfig},
};

fn tmp(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("kun-eval-{}-{tag}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn sine(rate: u32, secs: f32) -> Vec<f32> {
    let n = (rate as f32 * secs) as usize;
    (0..n).map(|i| 0.5 * (std::f32::consts::TAU * 440.0 * i as f32 / rate as f32).sin()).collect()
}

fn strings(v: &[&str]) -> Vec<String> {
    v.iter().map(|s| (*s).to_owned()).collect()
}

// ───────────── word errors ─────────────

#[test]
fn wer_counts_each_kind_of_error() {
    assert_eq!(word_errors("a b c", "a b c"), (0, 3));
    assert_eq!(word_errors("a b c", "a x c"), (1, 3));
    assert_eq!(word_errors("a b c", "a c"), (1, 3));
    assert_eq!(word_errors("a b c", "a b x c"), (1, 3));
    assert_eq!(word_errors("a b c", ""), (3, 3), "an empty hypothesis deletes every word");
    assert_eq!(word_errors("", "a b"), (2, 0));
    assert!((wer(1, 4) - 0.25).abs() < 1e-9);
    assert!(wer(2, 0) > 1.0);
}

#[test]
fn normalise_folds_the_arabic_spellings() {
    assert_eq!(normalise("\u{0623}\u{0625}\u{0622}\u{0671}"), "\u{0627}\u{0627}\u{0627}\u{0627}", "alef forms");
    assert_eq!(normalise("على"), "علي", "alef maksura");
    assert_eq!(normalise("مدرسة"), "مدرسه", "teh marbuta");
    assert_eq!(normalise("مَرْحَبًا"), "مرحبا", "diacritics are dropped, not spaced");
    assert_eq!(normalise("مـرحبا"), "مرحبا", "tatweel is dropped");
    assert_eq!(normalise("\u{0660}\u{0661}\u{0662}\u{0663}\u{0664}\u{0665}\u{0666}\u{0667}\u{0668}\u{0669}"), "0123456789");
    assert_eq!(word_errors("افتح الصفحة ٣", "افتح الصفحه 3"), (0, 3));
}

#[test]
fn normalise_lowercases_and_spaces_every_mark() {
    assert_eq!(words("HOGWARTS, Kun!"), ["hogwarts", "kun"]);
    assert_eq!(words("«مرحبا» ، كيف؟ a-b…c; d۔"), ["مرحبا", "كيف", "a", "b", "c", "d"]);
    assert_eq!(words("don't $5"), ["don", "t", "5"]);
    assert_eq!(word_errors("Open the Sales, report!", "open the sales report"), (0, 4));
}

// ───────────── tags ─────────────

#[test]
fn tags_come_from_the_dashed_parts() {
    let t = parse_tags("mixed-names-osman-03").unwrap();
    assert_eq!((t.lang, t.names, t.noisy), (Lang::Mixed, true, false));
    let t = parse_tags("en-noisy-2").unwrap();
    assert_eq!((t.lang, t.names, t.noisy), (Lang::En, false, true));
    let t = parse_tags("AR-cmd-1").unwrap();
    assert_eq!((t.lang, t.names, t.noisy), (Lang::Ar, false, false));
    assert_eq!((Lang::Ar.hint(), Lang::En.hint(), Lang::Mixed.hint()), ("ar", "en", "ar"));
}

#[test]
fn a_name_without_one_language_is_refused() {
    assert_eq!(parse_tags("osman-names-3"), Err(TagError::NoLanguage));
    assert_eq!(parse_tags("english-1"), Err(TagError::NoLanguage));
    assert_eq!(parse_tags("ar-en-1"), Err(TagError::TwoLanguages));
}

// ───────────── names ─────────────

#[test]
fn a_name_said_twice_and_heard_once_counts_once() {
    let t = name_tallies("hogwarts and Hogwarts again", "hogwarts and school", &default_names());
    assert_eq!(t, [NameTally { name: "hogwarts".into(), total: 2, hits: 1 }]);
    let t = name_tallies("افتح بالقلم", "افتح بالقلم", &default_names());
    assert_eq!(t, [NameTally { name: "بالقلم".into(), total: 1, hits: 1 }]);
    assert_eq!(name_tallies("open the page", "open the page", &default_names()), Vec::<NameTally>::new());
}

#[test]
fn extra_hypothesis_mentions_do_not_add_hits() {
    let t = name_tallies("mkan", "mkan mkan mkan", &default_names());
    assert_eq!((t[0].total, t[0].hits), (1, 1));
}

#[test]
fn names_txt_overrides_the_defaults() {
    assert_eq!(parse_names("Foo\n\n foo \nBar!"), ["foo", "bar"]);
    let dir = tmp("names");
    assert_eq!(load_names(&dir), default_names());
    fs::write(dir.join("names.txt"), "osman\nHogwarts\n").unwrap();
    assert_eq!(load_names(&dir), ["osman", "hogwarts"]);
    fs::remove_dir_all(&dir).unwrap();
}

// ───────────── wav ─────────────

#[test]
fn wav_round_trips_at_every_rate() {
    for rate in [16_000, 44_100, 48_000] {
        let src = sine(rate, 0.25);
        let (back, got) = parse_wav(&wav_bytes(&src, rate)).unwrap();
        assert_eq!(got, rate);
        assert_eq!(back.len(), src.len());
        assert!(src.iter().zip(&back).all(|(a, b)| (a - b).abs() < 1e-3), "{rate} Hz");
    }
    let dir = tmp("wav");
    let path = dir.join("a.wav");
    write_wav(&path, &sine(44_100, 0.1), 44_100).unwrap();
    assert_eq!(read_wav(&path).unwrap().1, 44_100);
    fs::remove_dir_all(&dir).unwrap();
}

fn stereo_wav(frames: &[(i16, i16)], rate: u32) -> Vec<u8> {
    let data: Vec<u8> = frames.iter().flat_map(|(l, r)| [l.to_le_bytes(), r.to_le_bytes()].concat()).collect();
    let len = (data.len() as u32).to_le_bytes();
    let mut b = b"RIFF".to_vec();
    b.extend((36 + data.len() as u32).to_le_bytes());
    b.extend(b"WAVEfmt ");
    b.extend(16_u32.to_le_bytes());
    b.extend([1, 0, 2, 0]);
    b.extend(rate.to_le_bytes());
    b.extend((rate * 4).to_le_bytes());
    b.extend([4, 0, 16, 0]);
    b.extend(b"data");
    b.extend(len);
    b.extend(data);
    b
}

#[test]
fn stereo_is_averaged_to_mono() {
    let (s, rate) = parse_wav(&stereo_wav(&[(16_384, -16_384), (16_384, 16_384)], 48_000)).unwrap();
    assert_eq!(rate, 48_000);
    assert_eq!(s, [0.0, 0.5]);
}

#[test]
fn unknown_chunks_are_skipped_and_other_encodings_refused() {
    let plain = wav_bytes(&[0.5, -0.5, 0.25], 16_000);
    // A LIST chunk of odd size (so it carries a pad byte) between WAVE and fmt.
    let mut with_list = plain[..12].to_vec();
    with_list.extend(b"LIST");
    with_list.extend(3_u32.to_le_bytes());
    with_list.extend([1, 2, 3, 0]);
    with_list.extend(&plain[12..]);
    assert_eq!(parse_wav(&with_list).unwrap().0.len(), 3);

    let mut float = plain.clone();
    float[20] = 3; // IEEE float
    assert!(matches!(parse_wav(&float), Err(WavError::Unsupported)));
    let mut eight = plain.clone();
    eight[34] = 8;
    assert!(matches!(parse_wav(&eight), Err(WavError::Unsupported)));
    assert!(matches!(parse_wav(b"not a wav file at all"), Err(WavError::NotWav)));
    assert!(matches!(parse_wav(&wav_bytes(&[], 16_000)), Err(WavError::NoData)));
}

// ───────────── the folder ─────────────

#[test]
fn discovery_lists_what_it_cannot_score() {
    let dir = tmp("find");
    for (name, text) in [("ar-cmd-1", Some("افتح الصفحة")), ("mixed-names-osman-03", Some("open hogwarts")), ("en-noisy-2", None), ("cmd-4", Some("hello"))] {
        write_wav(&dir.join(format!("{name}.wav")), &sine(16_000, 0.1), 16_000).unwrap();
        if let Some(t) = text {
            fs::write(dir.join(format!("{name}.txt")), t).unwrap();
        }
    }
    let found = discover(&dir).unwrap();
    let names: Vec<&str> = found.clips.iter().map(|c| c.name.as_str()).collect();
    assert_eq!(names, ["ar-cmd-1", "mixed-names-osman-03"]);
    let skipped: Vec<&str> = found.skipped.iter().map(|s| s.name.as_str()).collect();
    assert_eq!(skipped, ["cmd-4", "en-noisy-2"]);
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn the_folder_is_the_argument_then_the_environment_then_the_default() {
    let default = Some(PathBuf::from("/d"));
    assert_eq!(resolve_dir(Some("/a"), Some("/e"), default.clone()), Some(PathBuf::from("/a")));
    assert_eq!(resolve_dir(None, Some("/e"), default.clone()), Some(PathBuf::from("/e")));
    assert_eq!(resolve_dir(Some(" "), Some(""), default.clone()), default);
    assert_eq!(resolve_dir(None, None, None), None);
}

// ───────────── the path ─────────────

#[test]
fn the_engine_stays_local_with_the_remote_one_configured() {
    let path = PathBuf::from("/m/ggml-small.bin");
    for engine in [EngineSetting::Auto, EngineSetting::Whisper, EngineSetting::Vibevoice] {
        let local = local_engine(VoiceConfig { engine, remote: true, ..VoiceConfig::default() }, path.clone());
        assert_eq!(local.path, path);
        assert!(!local.partial, "a full pass, not a draft");
    }
}

#[test]
fn flags_parse_and_bad_ones_are_refused() {
    let o = parse_opts(&strings(&["/clips", "--models", "base,turbo", "--stream", "--dept", "tech", "--no-hotwords", "--json", "--out", "s.txt"])).unwrap();
    assert_eq!((o.dir.as_deref(), o.stream, o.hotwords, o.json), (Some("/clips"), true, false, true));
    assert_eq!(o.models.len(), 2);
    assert_eq!((o.dept.as_deref(), o.out), (Some("tech"), Some(PathBuf::from("s.txt"))));
    let d = parse_opts(&[]).unwrap();
    assert_eq!((d.models.len(), d.hotwords, d.latency, d.days), (3, true, false, 7));
    assert_eq!(parse_opts(&strings(&["--latency", "--days", "3"])).unwrap().days, 3);
    assert_eq!(d.hours, None);
    let h = parse_opts(&strings(&["--latency", "--hours", "6"])).unwrap();
    assert_eq!((h.hours, window_secs(&h)), (Some(6), 21_600));
    let both = parse_opts(&strings(&["--days", "3", "--hours", "2"])).unwrap();
    assert_eq!(window_secs(&both), 7_200, "hours win");
    assert_eq!(window_secs(&parse_opts(&strings(&["--days", "3"])).unwrap()), 259_200);
    assert_eq!(parse_opts(&strings(&["--hours", "x"])).err().unwrap(), "--hours يحتاج عددًا صحيحًا · --hours needs a whole number");
    for bad in [&["--nope"][..], &["--models", "huge"], &["--models"], &["a", "b"], &["--days", "x"], &["--hours", "-1"], &["--hours"]] {
        assert!(parse_opts(&strings(bad)).is_err(), "{bad:?}");
    }
    assert_eq!(main(&strings(&["--agent"])), None);
    assert_eq!(main(&[]), None);
    assert_eq!(main(&strings(&["--voice-eval", "--nope"])), Some(2));
}

// ───────────── refused clips, capture ─────────────

fn who(clip: &str) -> Who<'_> {
    Who { clip, model: "base", tags: parse_tags(clip).unwrap() }
}

#[test]
fn a_refused_clip_is_all_deletions_and_stays_in_the_wer() {
    let names = default_names();
    let refused = ClipScore::refused(&who("ar-cmd-3"), "one two hogwarts", "لم نسمع صوتًا · no speech".into(), 2.0, &names);
    assert_eq!((refused.errors, refused.ref_words), (3, 3));
    assert_eq!((refused.names[0].total, refused.names[0].hits), (1, 0));
    let all = rows(std::slice::from_ref(&refused), &strings(&["base"]));
    let last = all.last().unwrap();
    assert_eq!((last.group, last.clips, last.words, last.errors), ("ALL", 1, 3, 3));
    assert!((last.wer_pct - 100.0).abs() < 1e-9 && last.secs_per_clip.abs() < 1e-12, "refused clips never decoded, so they carry no timing");
    assert_eq!(refused_list(&[refused])[0].clip, "ar-cmd-3");
}

#[test]
fn only_own_data_may_be_captured() {
    assert!(capture_allowed(Some(DataClass::Own), false));
    assert!(!capture_allowed(Some(DataClass::Private), false));
    assert!(!capture_allowed(None, false), "an unreadable class is refused");
    assert!(!capture_allowed(Some(DataClass::Own), true), "a private chat is never saved, whatever the department");
}

#[test]
fn capture_saves_a_wav_and_a_draft_beside_it() {
    let dir = tmp("cap");
    assert!(!capture_wanted(&dir));
    fs::write(dir.join("RECORD"), "").unwrap();
    assert!(capture_wanted(&dir));
    let wav = save_capture(&dir, &sine(16_000, 0.1), 16_000, "../ar", "مرحبا").unwrap();
    let name = wav.file_name().unwrap().to_string_lossy().into_owned();
    assert!(name.starts_with("ar-cap-") && wav.extension().is_some_and(|x| x == "wav"), "{name}");
    assert_eq!(wav.parent().unwrap(), dir);
    assert_eq!(fs::read_to_string(wav.with_extension("txt")).unwrap(), "مرحبا");
    assert_eq!(read_wav(&wav).unwrap().1, 16_000);
    fs::remove_dir_all(&dir).unwrap();
}

// ───────────── the printed scorecard ─────────────

fn fixed() -> Report {
    let names = default_names();
    let scores = vec![
        ClipScore::scored(&who("ar-cmd-1"), "open hogwarts now please", "open hogwarts now", 4.0, 1.0, &names),
        ClipScore::scored(&who("en-names-2"), "send to kun and kun", "send to kun and", 5.0, 2.0, &names),
    ];
    let models = strings(&["base"]);
    Report {
        header: Header {
            version: "0.0.0",
            os: "macos",
            arch: "aarch64",
            gpu: "metal",
            hotwords: true,
            hotword_count: 27,
            path: "clip",
            arm: "retry 0.2 · token cap off · flash off".to_owned(),
            page: None,
            folder: "/clips".into(),
            clips: 2,
        },
        warmups: vec![Warmup { model: "base".into(), load_secs: 0.5, first_decode_secs: 1.25 }],
        rows: rows(&scores, &models),
        names: names_blocks(&scores, &models),
        models_skipped: vec![Skip { name: "turbo".into(), reason: "not on disk".into() }],
        skipped: vec![],
        refused: refused_list(&scores),
    }
}

#[test]
fn the_table_has_the_numbers() {
    let out = render_text(&fixed());
    assert!(out.contains("Kun 0.0.0 · macos aarch64 · gpu metal · hotwords on (27) · path clip · retry 0.2 · token cap off · flash off · /clips · 2 clips"), "{out}");
    assert!(out.contains("WER %") && out.contains("x real time"), "{out}");
    let row = |group: &str| out.lines().find(|l| l.starts_with("base") && l.split_whitespace().nth(1) == Some(group)).unwrap_or_default().to_owned();
    assert!(row("ar").contains("25.0"), "{out}");
    assert!(row("en").contains("20.0"), "{out}");
    let all = row("ALL");
    assert!(all.contains("22.2") && all.contains("1.50") && all.contains("3.0"), "{all}");
    assert!(!out.lines().any(|l| l.split_whitespace().nth(1) == Some("noisy")), "an empty group has no row");
    assert!(out.contains("names [base]: 2/3 (67%)") && out.contains("kun") && out.contains("1/2 (50%)"), "{out}");
    assert!(out.contains("turbo: not on disk") && out.contains("first decode 1.25 s"), "{out}");
}

#[test]
fn the_json_is_one_object() {
    let json = render_json(&fixed());
    let v: serde_json::Value = serde_json::from_str(&json).unwrap();
    assert_eq!(v["header"]["path"], "clip");
    assert_eq!(v["rows"][0]["group"], "ar");
    assert_eq!(v["names"][0]["hits"], 2);
    assert_eq!(v["models_skipped"][0]["name"], "turbo");
}

#[test]
fn the_header_says_which_page_language_was_forced() {
    let mut r = fixed();
    assert!(!render_text(&r).contains("page forced") && render_json(&r).find("\"page\"").is_none(), "unchanged without --page");
    r.header.page = Some("en");
    assert!(render_text(&r).contains("path clip · page forced en · retry 0.2 · token cap off · flash off · /clips"));
    let v: serde_json::Value = serde_json::from_str(&render_json(&r)).unwrap();
    assert_eq!(v["header"]["page"], "en");
}
