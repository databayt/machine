use serde_json::json;

use super::signin_rules::{Ask, Budget, Mail, Reason, Step, host_ok, link_ok, parse_acct, parse_mail, recipe, restricted, step_from, PRIMARY, RECIPES, SECONDARY};

#[test]
fn google_seats_are_skipped_for_good() {
    for id in ["gemini", "nanobanana", "veo"] {
        assert!(restricted(id), "{id}");
        assert!(recipe(id).is_none(), "{id} has no recipe to run");
    }
    assert!(!restricted("chatgpt"));
}

#[test]
fn every_chat_seat_has_a_recipe_with_both_identities_in_order() {
    let ids: Vec<&str> = RECIPES.iter().map(|r| r.id).collect();
    assert_eq!(ids, ["chatgpt", "claude", "deepseek", "glm", "grok", "perplexity"]);
    for r in RECIPES {
        assert_eq!(r.services, [PRIMARY, SECONDARY], "{}: primary first, secondary as the fallback", r.id);
        assert!(!r.sender.is_empty() && !r.hosts.is_empty(), "{}", r.id);
        assert!(r.hosts.iter().all(|h| !h.contains('/') && !h.starts_with('.')), "{}: bare domains", r.id);
    }
    assert_eq!(recipe("chatgpt").unwrap().sender, "openai");
    assert_eq!(recipe("claude").unwrap().sender, "anthropic");
    assert!(recipe("pinterest").is_none());
}

#[test]
fn the_page_answer_maps_to_a_move() {
    let need = |n: &str| step_from(&json!({ "need": n }));
    assert_eq!(need("email"), Step::Ask(Ask::Email));
    assert_eq!(need("password"), Step::Ask(Ask::Password));
    assert_eq!(need("code"), Step::Ask(Ask::Code));
    assert_eq!(need("continue"), Step::Wait);
    assert_eq!(need("done"), Step::Done);
    assert_eq!(need("noaccount"), Step::NoAccount);
    assert_eq!(need("captcha"), Step::Stop(Reason::Captcha));
    assert_eq!(need("signup"), Step::Stop(Reason::Signup));
    assert_eq!(need("blocked"), Step::Stop(Reason::Blocked));
    assert_eq!(need("unknown"), Step::Stop(Reason::Unknown));
    assert_eq!(need("something new"), Step::Stop(Reason::Unknown), "never guess");
    assert_eq!(step_from(&json!({})), Step::Stop(Reason::Unknown));
    assert_eq!(step_from(&json!({ "adapter": false })), Step::Wait, "the adapter is still loading");
    assert_eq!(step_from(&json!(null)), Step::Stop(Reason::Unknown));
}

#[test]
fn a_page_that_asks_again_is_refused_after_two_tries() {
    let mut b = Budget::default();
    assert!(b.take(Ask::Password));
    assert!(!b.take(Ask::Password), "a wrong password is sent once");
    assert!(b.take(Ask::Email) && b.take(Ask::Email));
    assert!(!b.take(Ask::Email));
    assert!(b.take(Ask::Code) && b.take(Ask::Code));
    assert!(!b.take(Ask::Code));
}

#[test]
fn mail_code_output_is_a_code_or_an_own_site_link() {
    let hosts = ["openai.com", "chatgpt.com"];
    assert_eq!(parse_mail("code: 123456\n", &hosts), Some(Mail::Code("123456".into())));
    assert_eq!(parse_mail("  code:  482913  ", &hosts), Some(Mail::Code("482913".into())));
    assert_eq!(
        parse_mail("link: https://auth.openai.com/email-verification?token=abc", &hosts),
        Some(Mail::Link("https://auth.openai.com/email-verification?token=abc".into()))
    );
    for bad in [
        "",
        "nothing matched",
        "code: 12",
        "code: 12 34 56",
        "code: 123456789012",
        "link: http://auth.openai.com/x",
        "link: https://evil.test/x",
        "link: https://openai.com.evil.test/x",
        "link: https://user@openai.com/x",
        "link: javascript:alert(1)",
    ] {
        assert_eq!(parse_mail(bad, &hosts), None, "{bad:?}");
    }
}

#[test]
fn hosts_match_the_site_and_its_subdomains_only() {
    let hosts = ["z.ai"];
    assert!(host_ok("z.ai", &hosts) && host_ok("chat.z.ai", &hosts) && host_ok("CHAT.Z.AI", &hosts));
    for bad in ["evilz.ai", "z.ai.evil.test", "", "ai"] {
        assert!(!host_ok(bad, &hosts), "{bad:?}");
    }
    assert!(link_ok("https://chat.z.ai/auth", &hosts));
    assert!(!link_ok("https://chat.z.ai@evil.test/", &hosts));
    assert!(!link_ok("not a url", &hosts));
}

#[test]
fn the_account_comes_from_the_keychain_attribute_listing() {
    let listing = "keychain: \"/Users/x/Library/Keychains/login.keychain-db\"\nversion: 512\nclass: \"genp\"\nattributes:\n    0x00000007 <blob>=\"databayt-primary\"\n    \"acct\"<blob>=\"person@example.com\"\n    \"svce\"<blob>=\"databayt-primary\"\n";
    assert_eq!(parse_acct(listing).as_deref(), Some("person@example.com"));
    assert_eq!(parse_acct("\"acct\"<blob>=<NULL>\n"), None);
    assert_eq!(parse_acct("\"acct\"<blob>=\"\"\n"), None);
    assert_eq!(parse_acct("nothing"), None);
}

#[test]
fn reasons_are_short_kebab_words() {
    for r in [
        Reason::SignedIn, Reason::Restricted, Reason::Unsupported, Reason::NoKeychain, Reason::NoEmail, Reason::Busy, Reason::NoAdapter,
        Reason::OpenFailed, Reason::Captcha, Reason::Signup, Reason::Blocked, Reason::Unknown, Reason::NoAccount, Reason::NoCode,
        Reason::Rejected, Reason::Stuck, Reason::NotSignedIn,
    ] {
        let s = r.as_str();
        assert!(!s.is_empty() && s.chars().all(|c| c.is_ascii_lowercase() || c == '-'), "{s}");
    }
}
