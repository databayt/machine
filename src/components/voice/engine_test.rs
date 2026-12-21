use super::*;

struct Fake(Result<&'static str, ()>);
impl SttEngine for Fake {
    fn transcribe<'a>(&'a self, _: &'a [f32], _: Option<&'a str>, _: &'a [String]) -> impl Future<Output = Result<Transcript, VoiceError>> + Send + 'a {
        let r = self.0;
        async move {
            r.map(|t| Transcript { text: t.into(), language: "en".into(), millis: 1, early: false }).map_err(|()| VoiceError::Model("boom".into()))
        }
    }
}

fn cfg(engine: EngineSetting, remote: bool) -> VoiceConfig {
    VoiceConfig { engine, remote, ..VoiceConfig::default() }
}

#[test]
fn auto_uses_vibevoice_only_for_long_clips_with_a_remote() {
    let long = LONG_CLIP_SECS * 16_000 + 1;
    let short = LONG_CLIP_SECS * 16_000;
    assert!(wants_vibevoice(cfg(EngineSetting::Auto, true), long));
    assert!(!wants_vibevoice(cfg(EngineSetting::Auto, true), short));
    assert!(!wants_vibevoice(cfg(EngineSetting::Auto, false), long));
    assert!(!wants_vibevoice(cfg(EngineSetting::Whisper, true), long));
    assert!(wants_vibevoice(cfg(EngineSetting::Vibevoice, false), 10));
}

#[tokio::test]
async fn any_vibevoice_failure_falls_back() {
    let ok = Fake(Ok("whisper text"));
    let bad = Fake(Err(()));
    let t = with_fallback(Some(&bad), &ok, &[0.0], None, &[]).await.unwrap();
    assert_eq!(t.text, "whisper text");
    let t = with_fallback(Some(&Fake(Ok("remote"))), &ok, &[0.0], None, &[]).await.unwrap();
    assert_eq!(t.text, "remote");
    let t = with_fallback(None::<&Fake>, &ok, &[0.0], None, &[]).await.unwrap();
    assert_eq!(t.text, "whisper text");
    assert!(with_fallback(Some(&bad), &bad, &[0.0], None, &[]).await.is_err());
}

#[test]
fn wav_header_is_valid() {
    let w = encode_wav(&[0.0, 1.0, -1.0]);
    assert_eq!(&w[..4], b"RIFF");
    assert_eq!(&w[8..16], b"WAVEfmt ");
    assert_eq!(w.len(), 44 + 6);
    assert_eq!(u32::from_le_bytes(w[40..44].try_into().unwrap()), 6);
    assert_eq!(i16::from_le_bytes([w[46], w[47]]), i16::MAX);
    assert_eq!(i16::from_le_bytes([w[48], w[49]]), -i16::MAX);
}

#[test]
fn output_shapes() {
    let segs = r#"{"segments":[{"start_time":0,"end_time":1,"speaker_id":0,"text":"hello"},{"text":"world"}]}"#;
    assert_eq!(parse_output(segs).unwrap(), "hello world");
    assert_eq!(parse_output(r#"{"text":" hi  there "}"#).unwrap(), "hi there");
    assert!(parse_output("nope").is_err());
    assert!(matches!(parse_output(r#"{"text":"  "}"#), Err(VoiceError::Silence)));
}

#[test]
fn params_cap_and_config_defaults() {
    let words: Vec<String> = (0..100).map(|i| i.to_string()).collect();
    assert_eq!(job_params(Some("ar"), &words)["hotwords"].as_array().unwrap().len(), 60);
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(load_config_in(dir.path()), VoiceConfig::default());
    std::fs::write(dir.path().join("voice.json"), r#"{"engine":"vibevoice"}"#).unwrap();
    assert_eq!(load_config_in(dir.path()).engine, EngineSetting::Vibevoice);
    assert_eq!(EngineSetting::parse(" Auto "), Some(EngineSetting::Auto));
    assert_eq!(EngineSetting::parse("x"), None);
}

fn near(a: Option<f32>, b: f32) -> bool {
    a.is_some_and(|a| (a - b).abs() < 1e-6)
}

#[test]
fn a_tongues_share_is_its_part_of_arabic_plus_english() {
    let t = Tongue { ar: 0.60, en: 0.20 };
    assert!(near(t.share("ar"), 0.75) && near(t.share("en"), 0.25));
    assert_eq!(t.share("fr"), None, "only the two languages have a share");
    assert_eq!(Tongue { ar: 0.03, en: 0.01 }.share("ar"), None, "heard neither");
    assert!(near(Tongue { ar: 0.05, en: 0.0 }.share("ar"), 1.0), "exactly 0.05 is heard");
    assert_eq!(Tongue { ar: 0.0, en: 0.0 }.share("en"), None);
}
