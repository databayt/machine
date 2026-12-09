use super::*;

#[test]
fn fast_and_roomy_is_fine_and_each_limit_says_which() {
    assert_eq!(judge(11_000, Some(5_000)), Fit { ms: 11_000, free_mb: Some(5_000), ok: true, why: None, cold_ms: None });
    assert!(judge(15_000, Some(3_000)).ok, "the limits are strict: over 15 s, under 3 GB");
    assert_eq!(judge(15_001, Some(8_000)).why.as_deref(), Some("slow"));
    assert_eq!(judge(2_000, Some(2_999)).why.as_deref(), Some("memory"));
    assert_eq!(judge(20_000, Some(1_000)).why.as_deref(), Some("memory"), "no room is the more useful thing to say");
    assert!(judge(2_000, None).ok, "memory that cannot be read does not condemn a fast computer");
    assert_eq!(judge(16_000, None).why.as_deref(), Some("slow"));
}

#[test]
fn memory_is_read_from_what_each_system_prints() {
    // This Mac, 16 GB, 34 % free.
    assert_eq!(parse_macos("34\n17179869184\n"), Some(5_570));
    assert_eq!(parse_macos("0\n17179869184"), Some(0));
    assert_eq!(parse_macos("101\n17179869184"), None);
    assert_eq!(parse_macos("x\ny"), None);
    assert_eq!(parse_macos(""), None);
    assert_eq!(parse_meminfo("MemTotal: 16000000 kB\nMemFree: 1 kB\nMemAvailable:    8192000 kB\n"), Some(8_000));
    assert_eq!(parse_meminfo("MemTotal: 1 kB\n"), None);
    assert_eq!(parse_windows("\r\n 4096000\r\n"), Some(4_000));
    assert_eq!(parse_windows("not a number"), None);
}

#[test]
fn a_fit_file_from_before_the_cold_time_still_reads() {
    let old: Fit = serde_json::from_str(r#"{"ms":4000,"free_mb":6000,"ok":true,"why":null}"#).unwrap();
    assert_eq!(old, Fit { ms: 4_000, free_mb: Some(6_000), ok: true, why: None, cold_ms: None });
    let new: Fit = serde_json::from_str(&serde_json::to_string(&Fit { cold_ms: Some(9_000), ..judge(3_000, None) }).unwrap()).unwrap();
    assert_eq!(new.cold_ms, Some(9_000));
    assert_eq!(judge(1, None).cold_ms, None);
}
