use serde_json::json;

use super::validation::{env_name, name, reason, value, wanted};

#[test]
fn names_are_one_safe_token() {
    for ok in ["OPENAI_API_KEY", "a", "x.y-z_1", &"a".repeat(64)] {
        assert!(name(ok).is_ok(), "{ok}");
    }
    for bad in ["", "a b", "a;b", "a$(b)", "a\"b", "a/b", "a\nb", "é", &"a".repeat(65)] {
        assert!(name(bad).is_err(), "{bad:?}");
    }
}

#[test]
fn env_names_are_identifiers() {
    assert!(env_name("OPENAI_API_KEY").is_ok() && env_name("_x1").is_ok());
    for bad in ["", "1A", "A-B", "A B", "A=B", &"A".repeat(65)] {
        assert!(env_name(bad).is_err(), "{bad:?}");
    }
}

#[test]
fn the_reason_is_one_clean_line() {
    assert_eq!(reason("  to call\n the   API ").unwrap(), "to call the API");
    assert!(reason("   ").is_err() && reason("a\u{7}b").is_err());
    assert_eq!(reason(&"x".repeat(500)).unwrap().chars().count(), 240);
}

#[test]
fn a_value_cannot_carry_a_line_break() {
    assert!(value("sk-abc 123 \"q\" \\").is_ok());
    for bad in ["", "a\nb", "a\rb", "a\0b", &"x".repeat(8193)] {
        assert!(value(bad).is_err());
    }
}

#[test]
fn a_call_is_checked_whole() {
    let w = wanted(&json!({ "name": "K", "reason": "why", "env": "K_ENV" })).unwrap();
    assert_eq!((w.name.as_str(), w.env.as_deref()), ("K", Some("K_ENV")));
    assert_eq!(wanted(&json!({ "name": "K", "reason": "why" })).unwrap().env, None);
    for bad in [json!({}), json!({ "name": "K" }), json!({ "name": "K;", "reason": "r" }), json!({ "name": 3, "reason": "r" }), json!({ "name": "K", "reason": "r", "env": "1x" }), json!(null)] {
        assert!(wanted(&bad).is_err(), "{bad}");
    }
}
