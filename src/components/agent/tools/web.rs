//! `web_fetch`: a web page as markdown. No second model reads it; the page comes back whole (cut at 100k characters).

use std::time::Duration;

use serde_json::{Value, json};
use url::{Host, Url};

use super::{
    args::{opt_str, req_str, tri},
    ssrf::{check_scheme, resolve_public},
};
use crate::agent::{
    tool::{Tool, ToolCtx, ToolOutput},
    wire::BoxFut,
};

const TIMEOUT: Duration = Duration::from_secs(30);
const BODY_MAX: usize = 5 * 1024 * 1024;
const TEXT_MAX: usize = 100_000;
const HOPS: usize = 5;

pub struct WebFetch;

impl Tool for WebFetch {
    fn name(&self) -> &'static str {
        "web_fetch"
    }

    fn description(&self) -> &'static str {
        "Download one public web page and return it as markdown (pages that are not HTML come back as plain text). Only \
http and https addresses on the public internet work; this computer and the local network are off limits. Pages over \
5 MB are cut, and so is the markdown at 100000 characters. prompt is a note about what you are looking for; the page \
is returned whole, so read it for that."
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "url": {"type": "string", "description": "The full address, starting with http:// or https://."},
                "prompt": {"type": "string", "description": "What you hope to find on the page."}
            },
            "required": ["url"],
            "additionalProperties": false
        })
    }

    fn read_only(&self) -> bool {
        true
    }

    fn run<'a>(&'a self, ctx: &'a ToolCtx, input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            let raw = tri!(req_str(&input, "url"));
            let mut cancel = ctx.cancel.clone();
            let work = fetch(raw, false);
            let result = tokio::select! {
                r = work => r,
                () = crate::agent::run::cancelled(&mut cancel) => Err("interrupted".to_owned()),
            };
            match result {
                Ok(page) => {
                    let head = opt_str(&input, "prompt").map_or_else(String::new, |p| format!("Looking for: {p}\n\n"));
                    ToolOutput::text(format!("{head}{page}"))
                }
                Err(why) => ToolOutput::error(why),
            }
        })
    }
}

/// Fetches `raw` (following up to five redirects, each checked) and returns it as markdown or text.
/// `allow_private` exists for tests that talk to a server on this machine: it lets loopback through and nothing else.
///
/// # Errors
/// Words for the model: a refused address, a network failure, an HTTP error, or a body that is not text.
pub async fn fetch(raw: &str, allow_private: bool) -> Result<String, String> {
    let mut url = Url::parse(raw).map_err(|e| format!("`{raw}` is not a valid address: {e}"))?;
    for _ in 0..=HOPS {
        check_scheme(&url)?;
        let addrs = resolve_public(&url, allow_private).await?;
        let mut builder = reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).timeout(TIMEOUT).user_agent("Kun-agent/1.0");
        if let Some(Host::Domain(d)) = url.host() {
            builder = builder.resolve_to_addrs(d, &addrs);
        }
        let client = builder.build().map_err(|e| format!("could not set up the request: {e}"))?;
        let mut resp = client.get(url.clone()).header("accept", "text/html,text/markdown,text/plain;q=0.9,*/*;q=0.5").send().await.map_err(|e| format!("could not fetch {url}: {e}"))?;
        if resp.status().is_redirection() {
            let next = resp.headers().get("location").and_then(|v| v.to_str().ok()).ok_or("the page redirected without saying where")?;
            url = url.join(next).map_err(|e| format!("the page redirected to a bad address: {e}"))?;
            continue;
        }
        if !resp.status().is_success() {
            return Err(format!("{url} answered HTTP {}.", resp.status()));
        }
        let kind = resp.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or_default().to_ascii_lowercase();
        let mut body: Vec<u8> = Vec::new();
        let mut cut = false;
        while let Some(chunk) = resp.chunk().await.map_err(|e| format!("the download failed: {e}"))? {
            if body.len() + chunk.len() > BODY_MAX {
                body.extend_from_slice(&chunk[..BODY_MAX - body.len()]);
                cut = true;
                break;
            }
            body.extend_from_slice(&chunk);
        }
        return into_text(&url, &kind, &body, cut);
    }
    Err(format!("Too many redirects (more than {HOPS})."))
}

fn into_text(url: &Url, kind: &str, body: &[u8], cut: bool) -> Result<String, String> {
    let textual = kind.is_empty() || ["text/", "json", "xml", "javascript"].iter().any(|k| kind.contains(k));
    if !textual || body.iter().take(4096).any(|b| *b == 0) {
        return Err(format!("{url} is not a text page (content type {}).", if kind.is_empty() { "unknown" } else { kind }));
    }
    let text = String::from_utf8_lossy(body);
    let top: String = text.trim_start().chars().take(200).collect::<String>().to_ascii_lowercase();
    let sniffed = top.starts_with("<!doctype html") || top.starts_with("<html");
    let md = if kind.contains("html") || sniffed {
        htmd::HtmlToMarkdown::builder().skip_tags(vec!["script", "style", "noscript", "svg"]).build().convert(&text).map_err(|e| format!("could not read the page: {e}"))?
    } else {
        text.into_owned()
    };
    let mut out = format!("Source: {url}\n\n");
    if md.chars().count() > TEXT_MAX {
        out.extend(md.chars().take(TEXT_MAX));
        out.push_str("\n\n[... the page goes on; this is the first 100000 characters ...]");
    } else {
        out.push_str(&md);
        if cut {
            out.push_str("\n\n[... the page was larger than 5 MB and was cut ...]");
        }
    }
    Ok(out)
}
