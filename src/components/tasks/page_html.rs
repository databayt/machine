//! GitHub's rendered Markdown → HTML that may stand in the app's own page. GitHub already sanitizes it; this
//! is the second wall, because that page holds the app's IPC and anyone can write in a public issue.

use std::collections::HashSet;

use ammonia::Builder;

/// The classes `issue-page.css` draws. Any other is dropped, so a comment can never wear one of the app's own.
fn known_class(c: &str) -> bool {
    c.starts_with("pl-")
        || c.starts_with("markdown-alert")
        || matches!(c, "highlight" | "contains-task-list" | "task-list-item" | "task-list-item-checkbox" | "commit-link" | "issue-link" | "user-mention")
}

#[must_use]
pub(super) fn clean(html: &str) -> String {
    let mut b = Builder::default();
    b.add_tags(["input", "video"])
        .add_generic_attributes(["dir", "class"])
        .add_tag_attributes("input", ["checked"])
        .add_tag_attributes("details", ["open"])
        .add_tag_attributes("video", ["src"])
        // A checkbox that cannot be ticked is the only input there is.
        .set_tag_attribute_value("input", "type", "checkbox")
        .set_tag_attribute_value("input", "disabled", "")
        .set_tag_attribute_value("video", "controls", "")
        .url_schemes(HashSet::from(["https", "http", "mailto"]))
        .clean_content_tags(HashSet::from(["script", "style", "title", "template", "noscript", "svg"]))
        .attribute_filter(|_, attr, value| {
            if attr != "class" {
                return Some(value.into());
            }
            let kept = value.split_whitespace().filter(|c| known_class(c)).collect::<Vec<_>>().join(" ");
            (!kept.is_empty()).then(|| kept.into())
        });
    b.clean(html).to_string()
}
