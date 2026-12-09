use std::{fs, path::Path};

use serde_json::Value;

use super::{
    parse::parse_json,
    send_check::{allowed_args, required_args, valid_arg, valid_fix_hash, valid_send_hash},
    send_config::{
        CHECK_REASONS, FIX_REFUSALS, FIX_VERBS, IN_FLIGHT, MAX_NAME_CHARS, MAX_PREVIEW_CHARS,
    },
    send_types::{Approval, FixCount, FixLine, Outgoing, Proposal, SendMeta, SendPreview},
    valid_id,
    verdict::preview_verdict,
};

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).filter(|s| !s.is_empty() && s.len() <= 64).map(str::to_owned)
}

/// `cases-meta.json`: `{ "<caseId>": { approved: {hash, at}, sendUnknown: {reason, at, ...}, ... } }`. A case with neither is left out; a wrong
/// shape is nothing. Only fixed words and times come out: never the hash, `note` or `detail`.
#[must_use]
pub fn parse_meta(text_in: &str) -> Vec<SendMeta> {
    let Some(root) = parse_json(text_in) else { return Vec::new() };
    root.as_object()
        .into_iter()
        .flatten()
        .filter(|(id, m)| valid_id(id) && m.is_object())
        .filter_map(|(id, m)| {
            let approved = m.get("approved").filter(|a| a.is_object());
            let unknown = m.get("sendUnknown").filter(|u| u.is_object());
            if approved.is_none() && unknown.is_none() {
                return None;
            }
            Some(SendMeta {
                case_id: id.clone(),
                approved: approved.is_some(),
                approved_at: approved.and_then(|a| text(a, "at")),
                unknown: unknown.map(|u| {
                    text(u, "reason").filter(|r| r == IN_FLIGHT || CHECK_REASONS.contains(&r.as_str())).unwrap_or_else(|| "other".to_owned())
                }),
                unknown_at: unknown.and_then(|u| text(u, "at")),
            })
        })
        .collect()
}

/// `<claude>/state/support/cases-meta.json`; none yet is nothing.
#[must_use]
pub fn read_sends(claude: &Path) -> Vec<SendMeta> {
    fs::read_to_string(claude.join("state/support/cases-meta.json")).map(|t| parse_meta(&t)).unwrap_or_default()
}

/// Whether any case has an approved reply waiting: the minute timer's only reason to run.
#[must_use]
pub fn has_approved(meta_text: &str) -> bool {
    parse_meta(meta_text).iter().any(|m| m.approved)
}

/// Control characters and direction marks out, trimmed, cut to `max` characters; empty is none.
pub(super) fn plain(s: &str, max: usize) -> Option<String> {
    let marks = |c: char| matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{061c}' | '\u{feff}');
    let t: String = s.chars().filter(|c| !c.is_control() && !marks(*c)).take(max).collect();
    let t = t.trim().to_owned();
    (!t.is_empty()).then_some(t)
}

/// The preview line; `None` for anything that is not one (the caller turns that into a word).
#[must_use]
pub fn parse_preview(line: &str) -> Option<SendPreview> {
    let v = parse_json(line)?;
    if v.get("preview").and_then(Value::as_bool) != Some(true) {
        return None;
    }
    let body = v.get("text").and_then(Value::as_str).filter(|t| !t.trim().is_empty() && t.chars().count() <= MAX_PREVIEW_CHARS)?;
    let hash = v.get("hash").and_then(Value::as_str).filter(|h| valid_send_hash(h))?;
    let check = v.get("check").filter(|c| c.is_object());
    let ready = check.and_then(|c| c.get("ok")).and_then(Value::as_bool).unwrap_or(false);
    let reason = if ready {
        None
    } else {
        Some(
            check
                .and_then(|c| c.get("reason"))
                .and_then(Value::as_str)
                .filter(|r| CHECK_REASONS.contains(r))
                .unwrap_or("other")
                .to_owned(),
        )
    };
    Some(SendPreview {
        verdict: preview_verdict(ready, reason.as_deref()),
        text: body.trim().to_owned(),
        chat_title: v.get("chatTitle").and_then(Value::as_str).and_then(|t| plain(t, MAX_NAME_CHARS)),
        ready,
        reason,
        hash: hash.to_owned(),
    })
}

/// The approval line; `None` when the loop did not say `approved`.
#[must_use]
pub fn parse_approval(line: &str) -> Option<Approval> {
    let v = parse_json(line)?;
    (v.get("approved").and_then(Value::as_bool) == Some(true)).then(|| Approval { expires_at: text(&v, "expiresAt") })
}

/// The `outgoing` line: `{outgoing:true, waiting:0}` or `{outgoing:true, case, sent:true|false|"unknown", reason}`.
#[must_use]
pub fn parse_outgoing(line: &str) -> Option<Outgoing> {
    let v = parse_json(line)?;
    if v.get("outgoing").and_then(Value::as_bool) != Some(true) {
        return None;
    }
    if v.get("case").is_none() {
        return Some(Outgoing::Idle);
    }
    Some(match v.get("sent") {
        Some(Value::Bool(true)) => Outgoing::Sent,
        Some(Value::String(s)) if s == "unknown" => Outgoing::Unknown,
        _ => Outgoing::Waiting,
    })
}

/// `<school>/fixes/<caseId>.json` = `{"v":1,"playbook","verb","args":{…},"finding"}`; anything that is not exactly that is no proposal.
#[must_use]
pub fn parse_proposal(text_in: &str) -> Option<Proposal> {
    let v = parse_json(text_in)?;
    if v.get("v").and_then(Value::as_u64) != Some(1) {
        return None;
    }
    let verb = *FIX_VERBS.iter().find(|x| Some(**x) == v.get("verb").and_then(Value::as_str))?;
    let given = v.get("args").and_then(Value::as_object)?;
    let allowed = allowed_args(verb);
    if given.keys().any(|k| !allowed.contains(&k.as_str())) {
        return None;
    }
    let mut args = Vec::new();
    for name in allowed {
        if let Some(value) = given.get(*name) {
            let value = value.as_str()?;
            if !valid_arg(name, value) {
                return None;
            }
            args.push((*name, value.to_owned()));
        }
    }
    if required_args(verb).iter().any(|r| !args.iter().any(|(n, _)| n == r)) {
        return None;
    }
    if args.iter().any(|(n, _)| *n == "section") && args.iter().any(|(n, _)| *n == "section-name") {
        return None;
    }
    Some(Proposal { verb, args })
}

fn small_count(v: &Value, key: &str) -> Option<u32> {
    v.get(key).and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok())
}

/// The one line `fix.mjs` prints. The refusal is read from `refused` (not `error`/`reason`) and kept only if it is a known word.
#[must_use]
pub fn parse_fix_line(line: &str) -> Option<FixLine> {
    let v = parse_json(line)?;
    let ok = v.get("ok").and_then(Value::as_bool)?;
    let refused = (!ok).then(|| v.get("refused").and_then(Value::as_str).filter(|r| FIX_REFUSALS.contains(r)).unwrap_or("other").to_owned());
    let mut counts: Vec<FixCount> = v
        .get("counts")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(k, _)| (1..=24).contains(&k.len()) && k.chars().all(|c| c.is_ascii_alphabetic()))
        .filter_map(|(k, n)| Some(FixCount { name: k.clone(), n: u32::try_from(n.as_u64()?).ok()? }))
        .collect();
    counts.sort_by(|a, b| a.name.cmp(&b.name));
    Some(FixLine {
        ok,
        applied: v.get("applied").and_then(Value::as_bool).unwrap_or(false),
        refused,
        counts,
        sections: small_count(&v, "sectionsInGrade").or_else(|| small_count(&v, "sections")),
        window_open: v.get("windowOpen").and_then(Value::as_bool).unwrap_or(false),
        live_classes: small_count(&v, "liveClasses").unwrap_or(0),
        hash: v.get("hash").and_then(Value::as_str).filter(|h| valid_fix_hash(h)).map(str::to_owned),
        pin_stored: v.get("pinStored").and_then(Value::as_str).is_some_and(|s| s == "private-pins-folder"),
    })
}
