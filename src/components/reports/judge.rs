//! The verdict. Pure: no I/O, no clock. The default is `Hold`, which only routes the report to a person; a report is taken,
//! rejected or sent to support only when every rule for that verdict holds, and any doubt is a hold.

use super::{
    config::Config,
    parse::ours,
    types::{Answer, Facts, Outcome, Verdict},
};

const fn out(verdict: Verdict, why: &'static str) -> Outcome {
    Outcome { verdict, why }
}

fn is(a: &Answer, class: &str) -> bool {
    a.class == class
}

fn backs_support(a: &Answer, min: u8) -> bool {
    (is(a, "support") || is(a, "question")) && a.confidence >= min
}

/// `reject`: spam from every model that answered, Haiku among them and sure, words that are gibberish by rule too, from a reporter who is neither team nor in a role
/// that is never rejected. Destructive is never rejected.
fn rejects(two_b: Option<&Answer>, haiku: Option<&Answer>, facts: &Facts, cfg: &Config) -> Result<(), &'static str> {
    let Some(h) = haiku else { return Err("haiku_missing") };
    if !is(h, "spam") || two_b.is_some_and(|b| !is(b, "spam")) {
        return Err("not_spam");
    }
    if h.confidence < cfg.reject_min {
        return Err("spam_unsure");
    }
    if !facts.gibberish {
        return Err("spam_reads_like_words");
    }
    if facts.team {
        return Err("team_reporter");
    }
    if facts.role.as_deref().is_some_and(|r| cfg.never_reject_roles.iter().any(|n| n.eq_ignore_ascii_case(r))) {
        return Err("protected_role");
    }
    Ok(())
}

/// `take`: Haiku says a sure bug, the 2B (if it answered) did not say spam, destructive or feature, the reporter is signed in, the
/// page is ours.
fn takes(two_b: Option<&Answer>, haiku: Option<&Answer>, facts: &Facts, cfg: &Config) -> Result<(), &'static str> {
    let Some(h) = haiku else { return Err("haiku_missing") };
    if !is(h, "bug") {
        return Err("not_bug");
    }
    if h.confidence < cfg.take_min {
        return Err("bug_unsure");
    }
    if two_b.is_some_and(|b| is(b, "spam") || is(b, "destructive") || is(b, "feature")) {
        return Err("models_disagree");
    }
    if facts.anonymous {
        return Err("anonymous_reporter");
    }
    if !facts.host.as_deref().is_some_and(ours) {
        return Err("foreign_page");
    }
    Ok(())
}

/// `support`: Haiku (and the 2B, when it answered) say support or question, sure enough.
fn supports(two_b: Option<&Answer>, haiku: Option<&Answer>, cfg: &Config) -> Result<(), &'static str> {
    let Some(h) = haiku else { return Err("haiku_missing") };
    if two_b.is_some_and(|b| !backs_support(b, cfg.support_min)) || !backs_support(h, cfg.support_min) {
        return Err("not_support");
    }
    Ok(())
}

/// The verdict for a report, from what the two models said (`None` = no answer).
#[must_use]
pub fn combine(two_b: Option<&Answer>, haiku: Option<&Answer>, facts: &Facts, cfg: &Config) -> Outcome {
    if two_b.is_none() && haiku.is_none() {
        return out(Verdict::Hold, "no_answer");
    }
    let reject = rejects(two_b, haiku, facts, cfg);
    if reject.is_ok() {
        return out(Verdict::Reject, "spam");
    }
    if takes(two_b, haiku, facts, cfg).is_ok() {
        return out(Verdict::Take, "bug");
    }
    if supports(two_b, haiku, cfg).is_ok() {
        return out(Verdict::Support, "support");
    }
    // Why it is held, most telling first.
    let said = |class: &str| two_b.is_some_and(|b| is(b, class)) || haiku.is_some_and(|h| is(h, class));
    if said("destructive") {
        return out(Verdict::Hold, "destructive");
    }
    if haiku.is_none() {
        return out(Verdict::Hold, "haiku_missing");
    }
    if let Err(why) = reject
        && haiku.is_some_and(|h| is(h, "spam"))
        && why != "not_spam"
    {
        return out(Verdict::Hold, why);
    }
    if let (Some(b), Some(h)) = (two_b, haiku)
        && b.class != h.class
    {
        return out(Verdict::Hold, "models_disagree");
    }
    if haiku.is_some_and(|h| is(h, "bug"))
        && let Err(why) = takes(two_b, haiku, facts, cfg)
    {
        return out(Verdict::Hold, why);
    }
    out(Verdict::Hold, "needs_a_person")
}
