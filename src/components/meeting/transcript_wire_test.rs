use super::*;

fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
    let mut h = HeaderMap::new();
    for (k, v) in pairs {
        h.insert(*k, v.parse().unwrap());
    }
    h
}

fn body(samples: usize) -> Vec<u8> {
    std::iter::repeat_n(0.25_f32, samples)
        .flat_map(f32::to_le_bytes)
        .collect()
}

#[test]
fn percent_encoded_names_come_back_as_they_were() {
    assert_eq!(percent_decode("Alice%20B"), "Alice B");
    assert_eq!(percent_decode("%D8%B9%D9%84%D9%8A"), "علي");
    assert_eq!(percent_decode("100%"), "100%");
    assert_eq!(percent_decode("%zz%4"), "%zz%4");
    let all = "a%20b%2F%C3%A9";
    assert_eq!(percent_decode(all), "a b/é");
}

#[test]
fn a_feed_request_is_read_and_resampled() {
    let h = headers(&[
        ("x-transcript", "7"),
        ("x-track", "user%2D1"),
        ("x-name", "%D8%B9%D9%84%D9%8A"),
        ("x-rate", "48000"),
    ]);
    let f = parse_feed(&h, &body(4_800)).unwrap();
    assert_eq!(
        (f.id, f.track.as_str(), f.name.as_str()),
        (7, "user-1", "علي")
    );
    assert_eq!(f.pcm.len(), 1_600);
}

#[test]
fn a_bad_request_is_refused() {
    let ok = [("x-transcript", "7"), ("x-track", "a"), ("x-rate", "48000")];
    assert!(
        parse_feed(&headers(&ok), &body(480)).is_ok(),
        "the name may be missing"
    );
    for skip in ["x-transcript", "x-track", "x-rate"] {
        let h: Vec<_> = ok.iter().copied().filter(|(k, _)| *k != skip).collect();
        assert!(parse_feed(&headers(&h), &body(480)).is_err(), "{skip}");
    }
    assert!(
        parse_feed(
            &headers(&[
                ("x-transcript", "7"),
                ("x-track", "%0A"),
                ("x-rate", "48000")
            ]),
            &body(480)
        )
        .is_err(),
        "an identity of control characters"
    );
    assert!(
        parse_feed(&headers(&ok), &[0, 0, 0]).is_err(),
        "not whole samples"
    );
    assert!(
        parse_feed(
            &headers(&[("x-transcript", "7"), ("x-track", "a"), ("x-rate", "5")]),
            &body(480)
        )
        .is_err(),
        "a rate nobody has"
    );
}

#[test]
fn long_names_are_cut() {
    let h = headers(&[
        ("x-transcript", "1"),
        ("x-track", "a"),
        ("x-name", &"b".repeat(100)),
        ("x-rate", "16000"),
    ]);
    assert_eq!(parse_feed(&h, &body(160)).unwrap().name.chars().count(), 40);
}
