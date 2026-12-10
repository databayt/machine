//! The rich body of an outgoing message: what the composer wrote, cleaned to the formatting a mail client shows and nothing
//! that fetches, runs or phones home. Pure: no network, nothing logged.

use std::collections::HashSet;

use ammonia::Builder;

/// The only CSS properties that survive a `style` attribute.
const STYLE_PROPS: [&str; 5] = ["color", "font-size", "font-family", "text-align", "direction"];

/// A CSS value is plain words, numbers, colours (`#a0b`, `rgb(1,2,3)`) and quoted font names; nothing else.
fn value_ok(v: &str) -> bool {
    let lower = v.to_ascii_lowercase();
    !v.is_empty()
        && !["url(", "expression", "javascript", "@import", "var(", "calc("].iter().any(|bad| lower.contains(bad))
        && v.chars().all(|c| c.is_alphanumeric() || " #,.%()-_'\"".contains(c))
}

/// `style` cut down to the allowed properties; `None` when nothing is left.
fn style_of(css: &str) -> Option<String> {
    let kept: Vec<String> = css
        .split(';')
        .filter_map(|d| {
            let (prop, val) = d.split_once(':')?;
            let prop = prop.trim().to_ascii_lowercase();
            let val = val.trim();
            (STYLE_PROPS.contains(&prop.as_str()) && value_ok(val)).then(|| format!("{prop}: {val}"))
        })
        .collect();
    (!kept.is_empty()).then(|| kept.join("; "))
}

/// A pixel size or a percentage, for `width` and `height`.
fn size_ok(v: &str) -> bool {
    let n = v.trim().trim_end_matches('%');
    !n.is_empty() && n.len() <= 5 && n.chars().all(|c| c.is_ascii_digit())
}

/// Cleans the composer's HTML.
#[must_use]
pub(super) fn sanitize(html: &str) -> String {
    let mut b = Builder::empty();
    b.tags(HashSet::from([
        "p", "br", "b", "strong", "i", "em", "u", "s", "a", "ul", "ol", "li", "blockquote", "span", "div", "img", "table", "tbody", "tr", "td", "th",
    ]))
    .tag_attributes(
        [
            ("a", HashSet::from(["href"])),
            ("img", HashSet::from(["src", "alt", "width", "height"])),
            ("p", HashSet::from(["style", "dir"])),
            ("div", HashSet::from(["style", "dir"])),
            ("span", HashSet::from(["style", "dir"])),
            ("blockquote", HashSet::from(["dir"])),
            ("td", HashSet::from(["colspan", "rowspan"])),
            ("th", HashSet::from(["colspan", "rowspan"])),
        ]
        .into_iter()
        .collect(),
    )
    .url_schemes(HashSet::from(["http", "https", "mailto", "tel"]))
    .link_rel(Some("noopener noreferrer"))
    .clean_content_tags(HashSet::from(["script", "style", "title", "template", "noscript"]))
    .attribute_filter(|element, attr, value| {
        let v = value.trim();
        match (element, attr) {
            (_, "style") => style_of(v).map(Into::into),
            (_, "dir") => ["ltr", "rtl", "auto"].contains(&v.to_ascii_lowercase().as_str()).then(|| v.to_ascii_lowercase().into()),
            ("img", "src") => v.to_ascii_lowercase().starts_with("https://").then(|| v.to_owned().into()),
            ("img", "width" | "height") => size_ok(v).then(|| v.to_owned().into()),
            _ => Some(value.into()),
        }
    });
    b.clean(html).to_string()
}

/// A plain-text version of cleaned HTML, for a message whose composer sent no text of its own.
#[must_use]
pub(super) fn plain_of(html: &str) -> String {
    let spaced = html
        .replace("<br>", "\n")
        .replace("<br/>", "\n")
        .replace("</p>", "\n\n")
        .replace("</div>", "\n")
        .replace("</li>", "\n")
        .replace("</tr>", "\n")
        .replace("</td>", " ");
    let bare = Builder::empty().clean(&spaced).to_string();
    let text = bare
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&");
    text.lines().map(str::trim_end).collect::<Vec<_>>().join("\n").trim().to_owned()
}
