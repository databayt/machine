//! The lines a run says to the person: refusals, notes and why Claude is unavailable.

use crate::{driver::{DriverKind, Unavailable}, model::{Brain, ladder::{Rung, rung_name}}, settings::FallbackPolicy};

/// The one line a refused private run ends with.
pub(super) fn private_refusal(arabic: bool) -> String {
    if arabic {
        "هذا عمل خاص (بيانات العملاء)، لذلك يعمل فقط على Claude بتسجيل دخولك الشخصي. اختر Claude من الإعدادات ← النموذج، أو استخدم أحد إجراءات البحث في هذا القسم.".into()
    } else {
        "This is private work (client data), so it runs only on Claude with your own sign-in. Choose Claude in Settings → Model, or use one of this department's research actions.".into()
    }
}

/// The line when private work asked of another agent runs on Claude.
pub(super) fn private_moved(asked: DriverKind, arabic: bool) -> String {
    let name = rung_name(&Rung::Agent(asked));
    if arabic {
        format!("ملاحظة: هذا عمل خاص، لذلك ينجزه Claude بدل {name}.")
    } else {
        format!("Note: this is private work, so Claude does it instead of {name}.")
    }
}

/// The line when the chosen repo's folder is not on this computer: the run goes on without it.
pub(super) fn repo_absent(repo: &str, arabic: bool) -> String {
    if arabic {
        format!("ملاحظة: مجلد {repo} ليس على هذا الجهاز بعد، لذلك أعمل من دون ملفاته. اختره من قائمة المستودعات لتنزيله.")
    } else {
        format!("Note: the {repo} folder is not on this computer yet, so I work without its files. Pick it in the repo menu to download it.")
    }
}

/// The end line of a private run whose Claude was unavailable: it waits, it does not move to a free model.
pub(super) fn private_waits(why: &Unavailable, arabic: bool) -> String {
    let reason = reason_text(why, arabic);
    if arabic {
        format!("Claude غير متاح ({reason}). هذا عمل خاص، لذلك ينتظر Claude ولا ينتقل إلى نموذج مجاني.")
    } else {
        format!("Claude isn't available ({reason}). This is private work, so it waits for Claude instead of moving to a free model.")
    }
}

/// What `refine` says when it is refused; the UI keeps the person's text as it is.
pub(super) fn refine_refusal(arabic: bool) -> String {
    if arabic {
        "هذا القسم يعمل على بيانات خاصة، فلا يُحسَّن النص على نموذج مجاني. اختر Claude من الإعدادات ← النموذج لاستخدام التحسين.".into()
    } else {
        "This department works on private data, so the brief is not rewritten on a free model. Choose Claude in Settings → Model to use it.".into()
    }
}

/// What stops a run that could have fallen back: `None` when the policy is automatic (go ahead and
/// fall back), else the error the person reads. `Off` is the normal error; `Ask` names the free route
/// that is ready and where to switch, since the chat has no one-tap action for it.
pub(super) fn fallback_stop(policy: FallbackPolicy, why: &Unavailable, ready: &[Brain], arabic: bool) -> Option<String> {
    let reason = reason_text(why, arabic);
    match (policy, arabic) {
        (FallbackPolicy::Auto, _) => None,
        (FallbackPolicy::Off, false) => Some(format!("Claude isn't available ({reason}).")),
        (FallbackPolicy::Off, true) => Some(format!("Claude غير متاح ({reason}).")),
        (FallbackPolicy::Ask, false) => Some(match ready.first() {
            Some(b) => format!("Claude isn't available ({reason}). {} is ready: choose it in Settings → Model (Use this), or set Fallback to Automatic, then send again.", b.label()),
            None => format!("Claude isn't available ({reason}) and no free route is ready. Open Settings → Model to set one up."),
        }),
        (FallbackPolicy::Ask, true) => Some(match ready.first() {
            Some(b) => format!("Claude غير متاح ({reason}). {} جاهز: اخترْه من الإعدادات ← النموذج (استخدم هذا)، أو اجعل البديل تلقائياً، ثم أرسل من جديد.", b.label()),
            None => format!("Claude غير متاح ({reason}) ولا يوجد مسار مجاني جاهز. افتح الإعدادات ← النموذج لإعداده."),
        }),
    }
}

/// The one-line note for a first turn whose department is not the one the person selected. `selected` is
/// the person's department, `requested` the gate's pick, `used` the one the run gets (the pick, unless the
/// profile lacks it). `None` when nothing moved. It starts with `Note: ` and is one paragraph, so the chat
/// shows it as the message's note.
pub(super) fn dept_note(selected: &str, requested: Option<&str>, used: &str, arabic: bool) -> Option<String> {
    match requested {
        Some(r) if r == used && used != selected => Some(if arabic {
            format!("ملاحظة: نُقل الطلب إلى {used} لأنه من عمله.")
        } else {
            format!("Note: moved to {used}, because the request reads as {used} work.")
        }),
        Some(r) if r != used => Some(if arabic {
            format!("ملاحظة: القسم {r} ليس في ملفك، لذلك استُخدم {used}.")
        } else {
            format!("Note: {r} isn't in your profile, so {used} is used.")
        }),
        _ => None,
    }
}

/// The leading text events of a run. Only one `Note: ` paragraph is recognised by the chat, so when the
/// department note is present the missing repo's line and the fallback notice join it (separated by a space);
/// without it they go out as before, one event each.
pub(super) fn lead_notes(dept: Option<String>, absent: Option<String>, notice: Option<String>) -> Vec<String> {
    let Some(mut first) = dept else {
        return absent.into_iter().chain(notice).collect();
    };
    for more in absent.into_iter().chain(notice) {
        first.push(' ');
        first.push_str(more.strip_prefix("Note: ").or_else(|| more.strip_prefix("ملاحظة: ")).unwrap_or(&more));
    }
    vec![first]
}

pub(super) fn is_arabic(text: &str) -> bool {
    text.chars().any(|c| ('\u{0600}'..='\u{06FF}').contains(&c))
}

/// Why Claude is unavailable, in a few words.
pub(super) fn reason_text(why: &Unavailable, arabic: bool) -> String {
    match (why, arabic) {
        (Unavailable::NotSignedIn, false) => "not signed in".into(),
        (Unavailable::NoSubscription, false) => "no subscription".into(),
        (Unavailable::UsageLimit { resets_at: Some(t) }, false) => format!("usage limit, resets {t}"),
        (Unavailable::UsageLimit { resets_at: None }, false) => "usage limit".into(),
        (Unavailable::Restricted, false) => "account needs verifying".into(),
        (Unavailable::Restricted, true) => "الحساب يحتاج إلى التحقق".into(),
        (Unavailable::NotSignedIn, true) => "لم يتم تسجيل الدخول".into(),
        (Unavailable::NoSubscription, true) => "لا يوجد اشتراك".into(),
        (Unavailable::UsageLimit { resets_at: Some(t) }, true) => format!("بلغت حد الاستخدام، يتجدد {t}"),
        (Unavailable::UsageLimit { resets_at: None }, true) => "بلغت حد الاستخدام".into(),
    }
}

/// The line shown (as agent text) before a fallback run. Names the route and the privacy caveat.
pub(super) fn fallback_notice(why: &Unavailable, route: Brain, arabic: bool) -> String {
    let (reason, label) = (reason_text(why, arabic), route.label());
    if arabic {
        format!("ملاحظة: Claude غير متاح ({reason}). هذا التشغيل يستخدم {label} مجانًا، والمزوّد المجاني يستطيع قراءة ما يُرسل إليه.")
    } else {
        format!("Note: Claude isn't available ({reason}). This run uses {label}, free. A free provider can read what it sends.")
    }
}

/// The line shown when a session stays on its earlier fallback.
pub(super) fn still_notice(route: Brain, arabic: bool) -> String {
    let label = route.label();
    if arabic {
        format!("ملاحظة: هذه الجلسة تبقى على {label} مجانًا لأن Claude لم يكن متاحًا سابقًا، والمزوّد المجاني يستطيع قراءة ما يُرسل إليه.")
    } else {
        format!("Note: this session stays on {label}, free, because Claude wasn't available earlier. A free provider can read what it sends.")
    }
}

/// The end-of-run error when no free route could take over.
pub(super) fn no_route_message(why: &Unavailable, tried: Option<(Brain, String)>, arabic: bool) -> String {
    let reason = reason_text(why, arabic);
    match (tried, arabic) {
        (None, false) => format!("Claude isn't available ({reason}) and no free route is ready. Open Settings → Model to set one up."),
        (Some((b, e)), false) => format!("Claude isn't available ({reason}), and {} could not start: {e} Check Settings → Model.", b.label()),
        (None, true) => format!("Claude غير متاح ({reason}) ولا يوجد مسار مجاني جاهز. افتح الإعدادات ← النموذج لإعداده."),
        (Some((b, e)), true) => format!("Claude غير متاح ({reason})، وتعذّر تشغيل {}: {e} راجع الإعدادات ← النموذج.", b.label()),
    }
}
