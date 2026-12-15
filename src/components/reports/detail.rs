//! One report's screen: the words, the metadata as label/value pairs, the decision, the evidence list and the fix's diff. Pure.
//! The service's `input` object is the reporter's form and what the app knew without asking (`context`); every field is optional.

use serde_json::Value;

use super::{
    board_types::{DecisionInfo, Detail, Evidence, Pair},
    wire::kind_of_name,
    work::Work,
};

const LINE_MAX: usize = 300;

fn text<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty())
}

fn short(s: &str) -> String {
    let flat = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() <= LINE_MAX { flat } else { format!("{}…", flat.chars().take(LINE_MAX - 1).collect::<String>()) }
}

fn join(parts: Vec<Option<String>>, sep: &str) -> String {
    parts.into_iter().flatten().collect::<Vec<_>>().join(sep)
}

/// The browser, the system and the kind of device in a user agent. Only what is plainly there; a frozen version says nothing.
#[must_use]
pub fn device_of(ua: &str) -> String {
    let major = |after: &str| ua.split(after).nth(1).and_then(|r| r.split(['.', ' ', ';', ')']).next()).filter(|v| !v.is_empty() && v.chars().all(|c| c.is_ascii_digit()));
    let browser = [("Edg/", "Edge"), ("OPR/", "Opera"), ("SamsungBrowser/", "Samsung Internet"), ("Firefox/", "Firefox"), ("FxiOS/", "Firefox"), ("CriOS/", "Chrome"), ("Chrome/", "Chrome"), ("Version/", "Safari")]
        .into_iter()
        .find(|(k, _)| ua.contains(k) && (*k != "Version/" || ua.contains("Safari/")))
        .map(|(k, n)| major(k).map_or_else(|| n.to_owned(), |v| format!("{n} {v}")));
    let os = if ua.contains("iPad") {
        Some("iPadOS")
    } else if ua.contains("iPhone") || ua.contains("iPod") {
        Some("iOS")
    } else if ua.contains("Android") {
        Some("Android")
    } else if ua.contains("Windows NT") {
        Some("Windows")
    } else if ua.contains("Mac OS X") {
        Some("macOS")
    } else if ua.contains("CrOS") {
        Some("ChromeOS")
    } else if ua.contains("Linux") {
        Some("Linux")
    } else {
        None
    };
    let form = if ua.contains("iPad") || ua.contains("Tablet") { "tablet" } else if ua.contains("Mobile") || ua.contains("iPhone") { "phone" } else { "desktop" };
    join(vec![Some(form.to_owned()), browser, os.map(str::to_owned)], " · ")
}

fn surface_name(s: &str) -> &str {
    match s {
        "web" => "web",
        "pwa" => "installed web app",
        "android" => "Android app",
        "ios" => "iOS app",
        "desktop" => "desktop app",
        other => other,
    }
}

/// The metadata of a report, a pair for each part that is known.
#[must_use]
pub fn meta_of(input: &Value) -> Vec<Pair> {
    let ctx = input.get("context").unwrap_or(&Value::Null);
    let s = |k: &str| text(ctx, k).map(str::to_owned);
    let n = |k: &str| ctx.get(k).and_then(Value::as_f64);
    let mut out: Vec<Pair> = Vec::new();
    let mut put = |key: &str, value: String| {
        if !value.is_empty() {
            out.push(Pair { key: key.to_owned(), value });
        }
    };
    put(
        "client",
        join(
            vec![
                s("surface").map(|x| surface_name(&x).to_owned()),
                text(input, "appVersion").map(|v| format!("version {v}")),
                s("build").map(|b| format!("build {}", b.chars().take(12).collect::<String>())),
                text(input, "lockVersion").map(|v| format!("lock {v}")),
            ],
            " · ",
        ),
    );
    let screen = s("screen").map(|x| format!("screen {x}{}", n("pixelRatio").map_or(String::new(), |p| format!(" @{p}"))));
    put(
        "device",
        join(vec![text(input, "userAgent").map(device_of), s("deviceModel"), s("os"), text(input, "viewport").map(|v| format!("window {v}")), screen, (ctx.get("touch").and_then(Value::as_bool) == Some(true)).then(|| "touch".to_owned())], " · "),
    );
    let online = match ctx.get("online").and_then(Value::as_bool) {
        Some(true) => Some("online".to_owned()),
        Some(false) => Some("offline".to_owned()),
        None => None,
    };
    put("state", join(vec![online, s("connection"), n("sincePageLoadSec").map(|x| format!("{x:.0} s after the page loaded")), s("timeZone")], " · "));
    let pages: Vec<&str> = ctx.get("lastPages").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
    put("cameFrom", pages.join(" → "));
    let failed: Vec<String> = ctx
        .get("failedRequests")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|r| {
                    let status = r.get("status").and_then(Value::as_u64).filter(|s| *s > 0).map_or("no answer".to_owned(), |s| s.to_string());
                    format!("{status} {} {}", r.get("method").and_then(Value::as_str).unwrap_or("GET"), r.get("path").and_then(Value::as_str).unwrap_or_default())
                })
                .collect()
        })
        .unwrap_or_default();
    put("failedRequests", failed.join("\n"));
    let errors: Vec<String> = input.get("consoleErrors").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).map(short).filter(|e| !e.is_empty()).take(8).collect()).unwrap_or_default();
    put("consoleErrors", errors.join("\n"));
    put("digest", s("digest").unwrap_or_default());
    for k in ["steps", "expected", "actual"] {
        put(k, text(input, k).map(str::to_owned).unwrap_or_default());
    }
    out
}

/// The decision the service stores (`decision` is its `{kind, confidence, reasonEn, reasonAr}`).
#[must_use]
pub fn decision_of(record: &Value) -> Option<DecisionInfo> {
    let verdict = text(record, "verdict")?.to_owned();
    let d = record.get("decision").unwrap_or(&Value::Null);
    Some(DecisionInfo {
        verdict,
        by: text(record, "decidedBy").map(str::to_owned),
        kind: text(d, "kind").map(str::to_owned),
        confidence: d.get("confidence").and_then(Value::as_u64).and_then(|c| u8::try_from(c).ok()),
        reason_en: text(d, "reasonEn").unwrap_or_default().to_owned(),
        reason_ar: text(d, "reasonAr").unwrap_or_default().to_owned(),
    })
}

/// The detail of one report from the service's record, the work file (when there is one) and its diff text.
#[must_use]
pub fn detail_of(record: &Value, work: Option<&Work>, diff: Option<String>) -> Detail {
    let input = record.get("input").unwrap_or(&Value::Null);
    let words = text(input, "description").or_else(|| text(record, "description")).unwrap_or_default().to_owned();
    let evidence = record
        .get("files")
        .and_then(Value::as_array)
        .map(|a| a.iter().enumerate().filter_map(|(i, f)| Some(Evidence { n: u8::try_from(i).ok().filter(|n| *n <= 9)?, name: f.as_str()?.to_owned(), kind: kind_of_name(f.as_str()?).to_owned() })).collect())
        .unwrap_or_default();
    Detail {
        ref_id: text(record, "ref").unwrap_or_default().to_owned(),
        words,
        meta: meta_of(input),
        decision: decision_of(record),
        evidence,
        diff,
        files: work.map(|w| w.files.clone()).unwrap_or_default(),
        test: work.and_then(|w| w.test.clone()),
    }
}
