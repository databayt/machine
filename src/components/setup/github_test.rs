use super::code_in;

#[test]
fn reads_the_code_from_ghs_own_line_only() {
    assert_eq!(code_in("! First copy your one-time code: 1A2B-3C4D"), Some("1A2B-3C4D".to_owned()));
    assert_eq!(code_in("Open this URL to continue: https://github.com/login/device"), None);
    assert_eq!(code_in("ref ABCD-1234"), None);
    assert_eq!(code_in("! First copy your one-time code: nope"), None);
}
