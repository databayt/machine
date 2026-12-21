//! Where a silent update brings the person back to, and what holds it off.

use super::{held, keep_back, set, take_back, url, valid_url};

#[test]
fn only_an_address_inside_the_app_is_kept() {
    for good in ["/en/", "/ar/?s=abc-1", "/en/notes/?path=a%2Fb.md"] {
        assert!(valid_url(good), "{good}");
    }
    for bad in ["", "/", "/fr/", "https://x.test/en/", "//x.test/en/", "/en//x.test", "/en/\\x", "/en/\n"] {
        assert!(!valid_url(bad), "{bad}");
    }
    assert!(!valid_url(&format!("/en/{}", "a".repeat(3000))));
}

#[test]
fn the_page_says_where_it_is_and_what_it_holds_and_is_taken_back_once() {
    set(Some("/ar/notes/".to_owned()), true);
    assert!(held());
    assert_eq!(url().as_deref(), Some("/ar/notes/"));
    set(Some("https://x.test/".to_owned()), false);
    assert!(!held());
    assert_eq!(url(), None);

    keep_back(Some("/en/?s=1".to_owned()));
    assert_eq!(take_back().as_deref(), Some("/en/?s=1"));
    assert_eq!(take_back(), None);
}
