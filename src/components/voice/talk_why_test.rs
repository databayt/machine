use super::*;

fn status(status: u16) -> ApiError {
    ApiError::Status { status, body: String::new() }
}

#[test]
fn every_code_is_its_lowercase_word() {
    use Why::*;
    let all = [Offline, Timeout, NoToken, Unauthorized, Limited, Off, Cap, Billing, Invalid, Server, Empty];
    let codes: Vec<&str> = all.iter().map(|w| w.code()).collect();
    assert_eq!(codes, ["offline", "timeout", "no_token", "unauthorized", "limited", "off", "cap", "billing", "invalid", "server", "empty"]);
}

#[test]
fn an_api_error_maps_to_its_code() {
    let code = |e: ApiError| Why::from_api(&e).code();
    assert_eq!(code(ApiError::NoToken), "no_token");
    assert_eq!(code(status(401)), "unauthorized");
    assert_eq!(code(status(403)), "unauthorized");
    assert_eq!(code(status(429)), "limited");
    assert_eq!(code(status(500)), "server");
    assert_eq!(code(status(404)), "server");
    assert_eq!(code(ApiError::Transport("dns".into())), "offline");
    assert_eq!(code(ApiError::Timeout("slow".into())), "timeout");
    assert_eq!(code(ApiError::Decode("x".into())), "server");
}

#[test]
fn an_sse_reason_maps_to_its_code() {
    for (reason, code) in [("off", "off"), ("cap", "cap"), ("billing", "billing"), ("invalid", "invalid"), ("model_error", "server"), ("", "server"), ("what", "server")] {
        assert_eq!(Why::from_reason(reason).code(), code, "{reason}");
    }
}

#[test]
fn only_the_road_and_the_server_are_retried_and_never_a_cancelled_turn() {
    let quick = Duration::from_millis(600);
    for w in [Why::Offline, Why::Timeout, Why::Server] {
        assert!(should_retry(w, false, quick), "{w:?}");
        assert!(!should_retry(w, true, quick), "{w:?} cancelled");
    }
    for w in [Why::NoToken, Why::Unauthorized, Why::Limited, Why::Off, Why::Cap, Why::Billing, Why::Invalid, Why::Empty] {
        assert!(!should_retry(w, false, quick), "{w:?}");
    }
}

#[test]
fn a_try_that_used_up_the_time_limit_is_not_asked_again() {
    assert!(should_retry(Why::Timeout, false, Duration::from_millis(4_900)));
    assert!(!should_retry(Why::Timeout, false, Duration::from_secs(5)));
    assert!(!should_retry(Why::Offline, false, Duration::from_secs(30)));
}

#[test]
fn the_failure_text_is_both_languages_with_the_code() {
    assert_eq!(failure_text("en", Why::Offline), "No internet. I cannot reach Kun · لا يوجد اتصال بالإنترنت. لا أستطيع الوصول إلى كن (offline)");
    assert_eq!(failure_text("ar", Why::Cap), "وصل الصوت إلى حد هذا الشهر · Voice has reached this month's limit (cap)");
}

#[test]
fn each_row_of_the_copy_table_is_used() {
    let en = |w| failure_text("en", w);
    assert!(en(Why::Timeout).starts_with("No internet. I cannot reach Kun") && en(Why::Timeout).ends_with("(timeout)"));
    assert!(en(Why::NoToken).starts_with("This computer is not signed in to Kun. Open Settings"));
    assert!(en(Why::Unauthorized).ends_with("(unauthorized)"));
    assert!(en(Why::Limited).starts_with("Too many requests. Try again in a minute"));
    assert!(failure_text("ar", Why::Limited).starts_with("طلبات كثيرة. حاول بعد دقيقة"));
    for w in [Why::Off, Why::Billing, Why::Invalid, Why::Server, Why::Empty] {
        assert!(en(w).starts_with("Kun's voice is not answering right now · صوت كن لا يرد الآن ("), "{w:?}");
        assert!(failure_text("ar", w).starts_with("صوت كن لا يرد الآن · Kun's voice"), "{w:?}");
    }
    // an unknown language reads English first, as before
    assert!(failure_text("fr", Why::Cap).starts_with("Voice has"));
}
