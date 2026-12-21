use serde_json::Value;

use super::types::{SeatStatus, WebError};

/// The initialization script: the adapter, guarded so a broken adapter never breaks the site.
#[must_use]
pub fn init_script(adapter: &str) -> String {
    format!("try {{\n{adapter}\n}} catch (e) {{ console.warn('kun web adapter', e); }}")
}

/// Wraps a body that evaluates to a JSON string so it runs once, safely, and re-injects the adapter
/// when the page lost it (`adapter` is the adapter source, or empty).
fn guarded(adapter: &str, body: &str) -> String {
    let inject = if adapter.is_empty() {
        String::new()
    } else {
        format!("if (!window.__kunWeb) {{ try {{\n{adapter}\n}} catch (e) {{}} }}\n")
    };
    format!(
        "(function () {{\n{inject}try {{\nvar w = window.__kunWeb;\nif (!w) return JSON.stringify({{ adapter: false, url: location.href }});\n{body}\n}} catch (e) {{ return JSON.stringify({{ error: String(e && e.message || e) }}); }}\n}})()"
    )
}

const STATUS_BODY: &str = "return JSON.stringify({ adapter: true, ready: !!w.ready(), needsLogin: !!w.needsLogin(), limit: w.limitHit() || null, busy: !!w.busy(), url: location.href, answer: String(w.lastAnswer() || ''), job: window.__kunJob || null });";

/// The status script: the adapter's four answers, the address, the last answer and the running send.
#[must_use]
pub fn status_script(adapter: &str) -> String {
    guarded(adapter, STATUS_BODY)
}

/// Starts `send(prompt)` in the page and returns at once; the promise's outcome lands in `window.__kunJob`.
#[must_use]
pub fn send_script(adapter: &str, prompt: &str) -> String {
    let text = serde_json::to_string(prompt).unwrap_or_else(|_| "\"\"".into());
    let body = format!(
        "window.__kunJob = {{ state: 'run' }};\nPromise.resolve().then(function () {{ return w.send({text}); }}).then(function () {{ window.__kunJob = {{ state: 'sent' }}; }}, function (e) {{ window.__kunJob = {{ state: 'fail', error: String(e && e.message || e) }}; }});\nreturn JSON.stringify({{ adapter: true, started: true }});"
    );
    guarded(adapter, &body)
}

/// The conversation so far, as `[{role, text}]`.
#[must_use]
pub fn transcript_script(adapter: &str) -> String {
    guarded(adapter, "return JSON.stringify({ adapter: true, turns: w.transcript() || [] });")
}

/// A page's evaluation result, decoded. wry hands back the JSON of the value; a script that returned
/// `JSON.stringify(x)` is therefore a JSON string of JSON, and an empty string means "no value" (an
/// exception, or `undefined`).
///
/// # Errors
/// When the page returned something that is not the JSON the scripts produce.
pub fn decode_result(raw: &str) -> Result<Value, WebError> {
    let raw = raw.trim();
    if raw.is_empty() || raw == "null" {
        return Ok(Value::Null);
    }
    let first: Value = serde_json::from_str(raw).map_err(|e| WebError::Page(format!("unreadable page answer: {e}")))?;
    match first {
        Value::String(inner) => serde_json::from_str(&inner).map_err(|e| WebError::Page(format!("unreadable page answer: {e}"))),
        other => Ok(other),
    }
}

/// `{adapter, ready, needsLogin, limit, busy, url}` from a status script's answer.
#[must_use]
pub fn status_from(v: &Value) -> SeatStatus {
    let text = |k: &str| v[k].as_str().filter(|s| !s.trim().is_empty()).map(str::to_owned);
    SeatStatus {
        adapter: v["adapter"].as_bool().unwrap_or(false),
        ready: v["ready"].as_bool().unwrap_or(false),
        needs_login: v["needsLogin"].as_bool().unwrap_or(false),
        limit: text("limit"),
        busy: v["busy"].as_bool().unwrap_or(false),
        url: text("url"),
        away: false,
    }
}

/// The adapter's `account()`, read once and synchronously: `{signedIn, plan}`, or null when the adapter has none.
const ACCOUNT_BODY: &str = "return JSON.stringify(typeof w.account === 'function' ? (w.account() || null) : null);";

/// The script that reads the adapter's account (re-injecting the adapter when the page lost it).
#[must_use]
pub fn account_script(adapter: &str) -> String {
    guarded(adapter, ACCOUNT_BODY)
}

/// The script that reads a task page's state: `{state, detail}` (`loading` while the adapter is not there yet).
pub const TASK_STATE_SCRIPT: &str = "(function () { try { var t = window.__kunTask; if (!t) return JSON.stringify({ state: 'loading', detail: '' }); return JSON.stringify(t.state()); } catch (e) { return JSON.stringify({ state: 'error', detail: String(e && e.message || e) }); } })()";

/// The script that makes the adapter's next automatic move with `input` (JSON), then reads the state.
#[must_use]
pub fn task_step_script(input: &Value) -> String {
    let input = serde_json::to_string(input).unwrap_or_else(|_| "{}".into());
    format!("(function () {{ try {{ var t = window.__kunTask; if (!t) return JSON.stringify({{ state: 'loading', detail: '' }}); var r = t.step({input}); return JSON.stringify(r && r.state ? r : t.state()); }} catch (e) {{ return JSON.stringify({{ state: 'error', detail: String(e && e.message || e) }}); }} }})()")
}

/// The script that makes the adapter's next sign-in move with `input` (`{email}`, `{password}`, `{code}` or `{}`).
/// It refuses to run (and so never hands a secret over) on a page outside `hosts`, the seat's own sites.
#[must_use]
pub(super) fn login_step_script(adapter: &str, input: &Value, hosts: &[&str]) -> String {
    let input = serde_json::to_string(input).unwrap_or_else(|_| "{}".into());
    let hosts = serde_json::to_string(hosts).unwrap_or_else(|_| "[]".into());
    let body = format!(
        "var hosts = {hosts}; var h = location.hostname;\nif (!h || location.href === 'about:blank') return JSON.stringify({{ need: 'continue', detail: 'loading' }});\nif (!hosts.some(function (x) {{ return h === x || h.slice(-(x.length + 1)) === '.' + x; }})) return JSON.stringify({{ need: 'blocked', detail: 'host' }});\nif (typeof w.loginStep !== 'function') return JSON.stringify({{ need: 'unknown', detail: 'no sign-in step' }});\nreturn JSON.stringify(w.loginStep({input}) || {{ need: 'unknown' }});"
    );
    guarded(adapter, &body)
}

/// The script that sends the seat's page to `url` (already checked by the caller).
#[must_use]
pub(super) fn navigate_script(url: &str) -> String {
    let url = serde_json::to_string(url).unwrap_or_else(|_| "\"\"".into());
    format!("(function () {{ try {{ location.assign({url}); return JSON.stringify({{ ok: true }}); }} catch (e) {{ return JSON.stringify({{ error: String(e && e.message || e) }}); }} }})()")
}
