use super::{
    super::{Lang, run::parse_opts},
    *,
};

fn strings(v: &[&str]) -> Vec<String> {
    v.iter().map(|s| (*s).to_owned()).collect()
}

fn leg(conf: f32) -> Leg {
    Leg { conf, ms: 100, wrong_pct: Some(10.0) }
}

fn row(group: &'static str, en: f32, ar: f32, detected: &str) -> ProbeRow {
    let own = if group == "en" { "en" } else { "ar" };
    ProbeRow {
        clip: format!("{group}-x"),
        group,
        own,
        secs: 3.0,
        en: leg(en),
        ar: leg(ar),
        detect: Detect { lang: detected.to_owned(), conf: 0.5, ms: 120, wrong_pct: None },
        spot: Spot { ar: 0.0, en: 0.0, share: Some(0.8), ms: 40 },
    }
}

/// A row whose detect-only pass gave the clip's own language `share` of `ar + en`, in `ms`.
fn spot_row(group: &'static str, share: Option<f32>, ms: u64) -> ProbeRow {
    let mut r = row(group, 0.5, 0.5, "ar");
    r.spot = Spot { ar: 0.0, en: 0.0, share, ms };
    r
}

#[test]
fn probe_flags_parse() {
    let o = parse_opts(&strings(&["--lang-probe", "/clips", "--models", "base", "--cut", "1.5", "--json"])).unwrap();
    assert_eq!((o.lang_probe, o.cut, o.dir.as_deref(), o.json, o.models.len()), (true, Some(1.5), Some("/clips"), true, 1));
    let d = parse_opts(&[]).unwrap();
    assert_eq!((d.lang_probe, d.cut, d.page), (false, None, None));
}

#[test]
fn page_flag_parses() {
    assert_eq!(parse_opts(&strings(&["--page", "en"])).unwrap().page, Some("en"));
    assert_eq!(parse_opts(&strings(&["--stream", "--page", "ar"])).unwrap().page, Some("ar"));
}

#[test]
fn bad_values_and_combinations_are_refused() {
    for bad in [
        &["--cut", "x"][..],
        &["--lang-probe", "--cut", "0"],
        &["--lang-probe", "--cut", "-2"],
        &["--lang-probe", "--cut", "inf"],
        &["--lang-probe", "--cut"],
        &["--cut", "2"],
        &["--page", "fr"],
        &["--page"],
        &["--lang-probe", "--page", "ar"],
        &["--lang-probe", "--stream"],
    ] {
        assert!(parse_opts(&strings(bad)).is_err(), "{bad:?}");
    }
    assert_eq!(super::super::run::main(&strings(&["--voice-eval", "--page", "fr"])), Some(2));
}

#[test]
fn the_page_overrides_the_hint_from_the_name() {
    assert_eq!(page_hint(None, Lang::En), "en");
    assert_eq!(page_hint(None, Lang::Ar), "ar");
    assert_eq!(page_hint(None, Lang::Mixed), "ar");
    for clip in [Lang::Ar, Lang::En, Lang::Mixed] {
        assert_eq!(page_hint(Some("en"), clip), "en");
        assert_eq!(page_hint(Some("ar"), clip), "ar");
    }
}

#[test]
fn a_cut_keeps_the_first_seconds() {
    let mut s = vec![0.5; 48_000];
    cut_samples(&mut s, 16_000, 1.5);
    assert_eq!(s.len(), 24_000);
    cut_samples(&mut s, 16_000, 10.0);
    assert_eq!(s.len(), 24_000, "a cut longer than the clip keeps it all");
}

#[test]
fn stats_are_min_median_max() {
    assert_eq!(stats(vec![0.9, 0.1, 0.5]), Stats { min: 0.1, median: 0.5, max: 0.9 });
    assert_eq!(stats(vec![0.2, 0.4, 0.6, 0.8]), Stats { min: 0.2, median: 0.5, max: 0.8 });
    assert_eq!(stats(vec![0.3]), Stats { min: 0.3, median: 0.3, max: 0.3 });
}

#[test]
fn the_groups_set_the_own_language_against_the_other() {
    let rows = vec![
        row("ar", 0.30, 0.90, "ar"),
        row("ar", 0.50, 0.80, "en"),
        row("ar", 0.40, 0.70, "ar"),
        row("en", 0.95, 0.20, "en"),
        row("mixed", 0.25, 0.85, "ar"),
    ];
    let g = summarize(&rows);
    assert_eq!(g.iter().map(|g| g.lang).collect::<Vec<_>>(), ["ar", "en", "mixed"]);
    let ar = &g[0];
    assert_eq!(ar.clips, 3);
    assert_eq!(ar.matching, Stats { min: 0.70, median: 0.80, max: 0.90 }, "an Arabic clip's own decode is the ar one");
    assert_eq!(ar.other, Stats { min: 0.30, median: 0.40, max: 0.50 });
    assert_eq!(ar.detect_right, 2);
    assert_eq!(g[1].matching, Stats { min: 0.95, median: 0.95, max: 0.95 }, "an English clip's own decode is the en one");
    assert_eq!(g[1].other, Stats { min: 0.20, median: 0.20, max: 0.20 });
    assert_eq!((g[2].matching.max, g[2].detect_right), (0.85, 1), "a mixed clip is dictated on the Arabic page");
    assert!(summarize(&[]).is_empty());
}

#[test]
fn the_table_prints_numbers_and_a_dash_after_a_cut() {
    let mut r = row("ar", 0.3, 0.9, "ar");
    let probe = |r: &ProbeRow, cut| {
        let model = ModelProbe { model: "base".into(), rows: vec![r.clone()], groups: summarize(std::slice::from_ref(r)), refused: vec![] };
        Probe { gpu: "off", version: "0.0.0", folder: "/clips".into(), hotwords: true, hotword_count: 4, cut_secs: cut, models: vec![model], models_skipped: vec![] }
    };
    let text = render_text(&probe(&r, None));
    assert!(text.contains("forced en: conf") && text.contains("detect: lang") && text.contains("wrong%"), "{text}");
    assert!(text.contains("gpu off") && text.contains("detect-only: p(ar)") && text.contains("p(en)") && text.contains("0.800"), "{text}");
    assert!(text.contains("at least 0.60: 1, 0.75: 1, 0.90: 0 of 1") && text.contains("detect-only 40 against forced decode 100"), "{text}");
    assert!(text.contains("ar-x") && text.contains("0.900") && text.contains("10.0"), "{text}");
    assert!(text.contains("detect named the own language 1 of 1"), "{text}");
    r.en.wrong_pct = None;
    r.ar.wrong_pct = None;
    let cut = render_text(&probe(&r, Some(1.5)));
    assert!(cut.contains("first 1.5 s of each clip") && !cut.contains("10.0"), "{cut}");
    let v: serde_json::Value = serde_json::from_str(&render_json(&probe(&r, Some(1.5)))).unwrap();
    assert_eq!((v["models"][0]["rows"][0]["clip"].as_str(), v["cut_secs"].as_f64()), (Some("ar-x"), Some(1.5)));
    assert!(v["models"][0]["rows"][0]["ar"]["wrong_pct"].is_null());
    assert!(!v.to_string().contains("text"), "no field carries words");
}

#[test]
fn the_cpu_flag_parses_and_names_the_gpu_off() {
    assert!(parse_opts(&strings(&["--cpu"])).unwrap().cpu);
    assert!(parse_opts(&strings(&["--lang-probe", "--cpu", "--cut", "2"])).unwrap().cpu);
    assert!(parse_opts(&strings(&["--stream", "--cpu"])).unwrap().cpu);
    assert!(!parse_opts(&[]).unwrap().cpu);
    assert_eq!(gpu_label(true), "off");
    assert_ne!(gpu_label(false), "off");
}

#[test]
fn medians_of_times_take_the_middle() {
    assert_eq!(median_ms(vec![]), 0);
    assert_eq!(median_ms(vec![90, 10, 50]), 50);
    assert_eq!(median_ms(vec![10, 20, 31, 90]), 25);
}

#[test]
fn the_summary_counts_the_shares_and_sets_the_times_side_by_side() {
    let rows = vec![
        spot_row("ar", Some(0.95), 30),
        spot_row("ar", Some(0.90), 50),
        spot_row("ar", Some(0.80), 40),
        spot_row("ar", Some(0.60), 60),
        spot_row("ar", Some(0.59), 70),
        spot_row("ar", None, 20),
        spot_row("en", Some(0.75), 10),
    ];
    let g = summarize(&rows);
    let ar = &g[0];
    assert_eq!((ar.at60, ar.at75, ar.at90, ar.unheard), (4, 3, 2, 1), "a share of exactly the floor counts; none counts as 0");
    assert!((ar.share.median - 0.7).abs() < 1e-6 && ar.share.min.abs() < 1e-6 && (ar.share.max - 0.95).abs() < 1e-6, "{:?}", ar.share);
    assert_eq!((ar.detect_ms, ar.forced_ms), (45, 100), "the forced ms is the clip's own language's decode");
    assert_eq!((g[1].at60, g[1].at75, g[1].at90, g[1].detect_ms), (1, 1, 0, 10));
}
