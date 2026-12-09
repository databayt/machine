//! Mail HTML → HTML that is safe to put in a sandboxed iframe. Pure: no network, nothing logged.
//!
//! Removed: scripts, styles blocks, forms and their inputs, frames, objects, event handlers, and every
//! URL that is not http, https, mailto, tel, or an image data URI. A remote `<img>` becomes a blocked
//! placeholder unless the user chose to show images; `cid:` images become data URIs from the message's
//! own parts. The page adds a second wall: `sandbox=""` and a CSP that forbids the network.

use std::{
    collections::{HashMap, HashSet},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

use ammonia::Builder;

/// Input bigger than this is not cleaned (the page falls back to the text).
pub const MAX_HTML_BYTES: usize = 1_500_000;

/// A grey square stands where a remote image was.
pub const BLOCKED_IMAGE: &str = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Crect width='24' height='24' fill='%23e5e7eb'/%3E%3C/svg%3E";

/// The cleaned HTML and whether a remote image was held back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cleaned {
    pub html: String,
    pub remote_blocked: bool,
}

/// CSS that can fetch, run or escape: dropped whole (the other styles of the element go with it).
fn style_is_safe(css: &str) -> bool {
    let c: String = css.chars().filter(|c| !c.is_whitespace() && !c.is_control()).collect::<String>().to_ascii_lowercase();
    !["url(", "@import", "expression(", "javascript:", "behavior:", "-moz-binding", "image-set(", "src(", "\\"].iter().any(|bad| c.contains(bad))
}

/// `cid` ids are matched without brackets and case-insensitively.
#[must_use]
pub fn cid_key(id: &str) -> String {
    id.trim().trim_start_matches('<').trim_end_matches('>').to_ascii_lowercase()
}

/// Cleans `html`. `cids` maps a content id (see [`cid_key`]) to a `data:` URI.
#[must_use]
#[allow(clippy::implicit_hasher)] // the one map type this crate passes
pub fn clean(html: &str, cids: &HashMap<String, String>, allow_remote: bool) -> Cleaned {
    let blocked = Arc::new(AtomicBool::new(false));
    let flag = Arc::clone(&blocked);
    let cids = cids.clone();
    let mut b = Builder::default();
    b.add_tags(["font", "center"])
        .add_generic_attributes([
            "style", "dir", "lang", "align", "valign", "bgcolor", "width", "height", "border", "cellpadding", "cellspacing",
            "color", "face", "size", "colspan", "rowspan", "title",
        ])
        .add_url_schemes(["data", "cid", "tel"])
        .link_rel(Some("noopener noreferrer nofollow"))
        .set_tag_attribute_value("a", "target", "_blank")
        .clean_content_tags(HashSet::from(["script", "style", "title", "template", "noscript"]))
        .attribute_filter(move |element, attr, value| {
            let v = value.trim();
            let lower = v.to_ascii_lowercase();
            if attr == "style" {
                return style_is_safe(v).then(|| v.to_owned().into());
            }
            match (element, attr) {
                ("img", "src") => {
                    if lower.starts_with("data:image/") {
                        Some(value.into())
                    } else if let Some(id) = lower.strip_prefix("cid:") {
                        Some(cids.get(&cid_key(id)).cloned().unwrap_or_else(|| BLOCKED_IMAGE.to_owned()).into())
                    } else if allow_remote && (lower.starts_with("https://") || lower.starts_with("http://")) {
                        Some(value.into())
                    } else {
                        flag.store(true, Ordering::Relaxed);
                        Some(BLOCKED_IMAGE.into())
                    }
                }
                // A link is a web page, a mail address or a phone; never data, cid or script.
                (_, "href") => (lower.starts_with("https://") || lower.starts_with("http://") || lower.starts_with("mailto:") || lower.starts_with("tel:"))
                    .then(|| value.into()),
                // Any other URL-bearing attribute that survived ammonia: no data or cid there.
                (_, "cite" | "src" | "usemap") if lower.starts_with("data:") || lower.starts_with("cid:") => None,
                _ => Some(value.into()),
            }
        });
    let html = b.clean(html).to_string();
    Cleaned { html, remote_blocked: blocked.load(Ordering::Relaxed) }
}
