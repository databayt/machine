//! Live voice from the shell: the seat's diagnostic line and the `kun-probe:` test hook.

use std::time::{Duration, Instant};

use serde_json::json;

use super::{
    backend::Backend,
    eval::{ensure, eval_value},
    queries::{adapters_dir, read_adapter},
    scripts::status_script,
    state::backend,
    voice::{HOME, SEAT, end, metric, start, state_of, voice_rect},
    voice_page::failure_kind,
};

/// `window.__kunWeb.diag()` on the seat (counts and flags only), or `null`.
fn diag_js() -> String {
    "(function(){try{var w=window.__kunWeb;if(!w||!w.diag)return JSON.stringify(null);return JSON.stringify(w.diag());}catch(e){return JSON.stringify({error:String(e&&e.message||e)});}})()".to_owned()
}

/// The seat's diagnostic snapshot as one compact JSON line ("none" when the seat is not open).
pub(super) async fn diag_line(b: &dyn Backend) -> String {
    let (win, min) = b.main_window(false);
    if !b.seat_exists(SEAT) {
        return format!("none win={win} min={min}");
    }
    match eval_value(b, SEAT, diag_js()).await {
        Ok(v) => format!("{v} win={win} min={min}"),
        Err(e) => format!("error: {e} win={win} min={min}"),
    }
}

/// A local test hook, reached through the door (`~/.kun/machine/door`, owner-only files) with a prompt that starts
/// `kun-probe:`. It lets the start / state / end sequence be run and measured from the shell, without a button.
/// Commands: `diag`, `start <lang> [dept] [repo]`, `state`, `end`, `place x y w h`, `hide`, `close`.
pub async fn probe(cmd: &str) -> String {
    let b = match backend() {
        Ok(b) => b,
        Err(e) => return format!("error: {e}"),
    };
    let b = b.as_ref();
    let mut parts = cmd.split_whitespace();
    let verb = parts.next().unwrap_or_default();
    let rest: Vec<&str> = parts.collect();
    let t0 = Instant::now();
    let out = match verb {
        "diag" => diag_line(b).await,
        "start" => {
            let lang = if rest.first() == Some(&"en") { "en" } else { "ar" };
            let dept = rest.get(1).copied().filter(|s| *s != "-");
            let repo = rest.get(2).copied().filter(|s| *s != "-");
            match start(b, dept, repo, lang).await {
                Ok(()) => format!("ok {}", diag_line(b).await),
                Err(e) => {
                    metric(&json!({ "engine": "chatgpt", "ok": false, "reason": failure_kind(&e.to_string()), "probe": true }));
                    format!("error: {e} {}", diag_line(b).await)
                }
            }
        }
        "state" => match state_of(b).await {
            Ok(s) => serde_json::to_string(&s).unwrap_or_default(),
            Err(e) => format!("error: {e}"),
        },
        "end" => match end(b).await {
            Ok(turns) => json!({ "turns": turns.len(), "chars": turns.iter().map(|t| t.text.chars().count()).sum::<usize>() }).to_string(),
            Err(e) => format!("error: {e}"),
        },
        "place" => {
            let n: Vec<f64> = rest.iter().filter_map(|s| s.parse().ok()).collect();
            if n.len() == 4 {
                let r = super::types::Rect { x: n[0], y: n[1], width: n[2], height: n[3] };
                match b.place_seat(SEAT, r, false) {
                    Ok(()) => diag_line(b).await,
                    Err(e) => format!("error: {e}"),
                }
            } else {
                "error: place x y w h".into()
            }
        }
        "status" => {
            let dir = adapters_dir(&crate::engine::kun_dir());
            let adapter = read_adapter(&dir, SEAT).unwrap_or_default();
            match eval_value(b, SEAT, status_script(&adapter)).await {
                Ok(v) => json!({ "ready": v["ready"], "busy": v["busy"], "job": v["job"], "answer": v["answer"].as_str().map_or(0, |a| a.chars().count()), "limit": v["limit"], "login": v["needsLogin"], "error": v["error"] }).to_string(),
                Err(e) => format!("error: {e}"),
            }
        }
        // Debug builds only: run a script in the seat and return its JSON (timing experiments).
        #[cfg(debug_assertions)]
        "js" => {
            let code = cmd.trim_start_matches("js").trim();
            match eval_value(b, SEAT, format!("(function(){{try{{return JSON.stringify((function(){{{code}}})());}}catch(e){{return JSON.stringify({{error:String(e)}});}}}})()")).await {
                Ok(v) => v.to_string(),
                Err(e) => format!("error: {e}"),
            }
        }
        "open" => {
            let opened = ensure(b, SEAT, None).and_then(|()| b.place_seat_behind(SEAT, voice_rect())).and_then(|()| b.navigate_seat(SEAT, HOME));
            match opened {
                Ok(()) => {
                    tokio::time::sleep(Duration::from_secs(6)).await;
                    diag_line(b).await
                }
                Err(e) => format!("error: {e}"),
            }
        }
        // Loads the adapter file again into the open page (no reload) and reports what it reads: tests a selector fix.
        "readapt" => {
            let dir = adapters_dir(&crate::engine::kun_dir());
            let adapter = read_adapter(&dir, SEAT).unwrap_or_default();
            let js = format!("(function(){{try{{window.__kunWeb=undefined;\n{adapter}\n;var w=window.__kunWeb,t=w.transcript();return JSON.stringify({{turns:t.length,roles:t.map(function(x){{return x.role}}).join(','),chars:t.map(function(x){{return x.text.length}}).join(','),last:w.lastAnswer().slice(0,80),busy:w.busy(),ready:w.ready(),login:w.needsLogin()}});}}catch(e){{return JSON.stringify({{error:String(e)}});}}}})()");
            match eval_value(b, SEAT, js).await {
                Ok(v) => v.to_string(),
                Err(e) => format!("error: {e}"),
            }
        }
        "showwin" => {
            let (win, min) = b.main_window(true);
            format!("win={win} min={min}")
        }
        "behind" => b.place_seat_behind(SEAT, voice_rect()).map_or_else(|e| format!("error: {e}"), |()| "behind".into()),
        "hide" => b.hide_seat(SEAT).map_or_else(|e| format!("error: {e}"), |()| "hidden".into()),
        "close" => {
            b.close_seat(SEAT);
            "closed".into()
        }
        _ => "error: unknown probe".into(),
    };
    format!("{out} ({} ms)", t0.elapsed().as_millis())
}
