use super::*;

fn strings(v: &[&str]) -> Vec<String> {
    v.iter().map(|s| (*s).to_owned()).collect()
}

#[test]
fn the_hidden_flags_are_taken_out_and_the_rest_is_left_for_the_ordinary_parser() {
    let (rest, arm) = strip(&strings(&["/clips", "--stream", "--retry-step", "1.0", "--token-cap", "on", "--flash", "off", "--paced"])).unwrap();
    assert_eq!(rest, ["/clips", "--stream", "--paced"]);
    assert_eq!(arm, Arm { retry_step: Some(1.0), token_cap: Some(true), flash: Some(false), name_fix: None, heard: None });
    let (rest, arm) = strip(&strings(&["--stream"])).unwrap();
    assert_eq!((rest, arm), (strings(&["--stream"]), Arm::default()));
}

#[test]
fn bad_values_missing_values_and_a_missing_stream_are_refused() {
    let bad = |v: &[&str]| strip(&strings(v)).unwrap_err();
    assert!(bad(&["--stream", "--retry-step", "0.5"]).contains("--retry-step"));
    assert!(bad(&["--stream", "--token-cap", "yes"]).contains("on or off"));
    assert!(bad(&["--stream", "--flash"]).contains("needs a value"));
    assert!(bad(&["--retry-step", "1.0"]).contains("--stream"));
    assert!(bad(&["--token-cap", "on"]).contains("--stream"));
    // Flash is the context's, not the road's: it needs no stream.
    assert_eq!(strip(&strings(&["--flash", "on"])).unwrap().1.flash, Some(true));
}

#[test]
fn the_ordinary_parser_still_refuses_what_it_does_not_know() {
    // Taken out here or not, a flag of the same family that is misspelt is an unknown option there.
    let (rest, _) = strip(&strings(&["--stream", "--retries", "1"])).unwrap();
    assert!(super::super::run::parse_opts(&rest).is_err());
}

#[test]
fn the_name_fix_flag_is_taken_out_and_needs_no_stream() {
    let (rest, arm) = strip(&strings(&["--name-fix", "off", "--models", "base"])).unwrap();
    assert_eq!(arm.name_fix, Some(false));
    assert_eq!(rest, strings(&["--models", "base"]));
    assert!(strip(&strings(&["--name-fix", "maybe"])).is_err());
    assert!(strip(&strings(&["--name-fix"])).is_err());
}
