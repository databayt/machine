//! The reader's document: the cleaned HTML of a message in a wrapper that picks its own direction (`dir=auto`, so Arabic mail
//! reads right to left), a content policy that forbids everything but the message's own styles and images (remote ones only
//! after the person asked), and links that open outside. The page shows it in `<iframe sandbox="" srcdoc>`; it used to build
//! it, and `sealed.fixture.json` holds what its version answered.

const READER_CSS: &str = "body{margin:0;padding:12px;font:15px/1.6 system-ui,-apple-system,'Segoe UI',sans-serif;color:#111;background:#fff;overflow-wrap:anywhere}\
img{max-width:100%;height:auto}table{max-width:100%}a{color:#0b57d0}\
blockquote{margin:0.5em 0;padding-inline-start:.75em;border-inline-start:3px solid #ddd;color:#555}pre{white-space:pre-wrap}\
img{animation:kunblur .45s ease-out both}@keyframes kunblur{from{filter:blur(12px);opacity:.3}to{filter:none;opacity:1}}@media (prefers-reduced-motion:reduce){img{animation:none}}";

/// The document for the sandboxed frame.
#[must_use]
pub(super) fn reader_doc(cleaned_html: &str, allow_remote: bool) -> String {
    let img = if allow_remote { "data: https: http:" } else { "data:" };
    let csp = format!("default-src 'none'; img-src {img}; style-src 'unsafe-inline'");
    format!(
        "<!doctype html><html><head><meta charset=\"utf-8\">\
<meta http-equiv=\"Content-Security-Policy\" content=\"{csp}\">\
<base target=\"_blank\"><style>{READER_CSS}</style></head>\
<body><div dir=\"auto\">{cleaned_html}</div></body></html>"
    )
}

#[cfg(test)]
#[path = "sealed_test.rs"]
mod tests;
