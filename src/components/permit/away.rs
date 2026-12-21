//! A system notice when a chat needs the person or has answered while they are in another app. It never carries the chat's
//! own words: a notice shows on a locked screen.

use tauri::{Manager as _, Runtime};
use tauri_plugin_notification::NotificationExt as _;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Why {
    /// Claude asks something, or wants a yes: the run waits.
    Asks,
    /// The turn is over.
    Answered,
}

/// The line of a notice. Pure.
pub(super) const fn line(why: Why, arabic: bool) -> &'static str {
    match (why, arabic) {
        (Why::Asks, false) => "Kun needs your answer to go on.",
        (Why::Asks, true) => "كن ينتظر ردك ليكمل.",
        (Why::Answered, false) => "Your reply is ready.",
        (Why::Answered, true) => "الرد جاهز.",
    }
}

/// Any Arabic letter: the same test the chat uses for the language of an ask.
pub(crate) fn is_arabic(text: &str) -> bool {
    text.chars().any(|c| ('\u{600}'..='\u{6ff}').contains(&c))
}

/// Tells the person, unless Kun is in front (the terminal's own window does not show the chat). No focus is taken.
pub(crate) fn tell<R: Runtime>(app: &tauri::AppHandle<R>, why: Why, arabic: bool) {
    if app.webview_windows().iter().any(|(label, w)| label != crate::terminal::WINDOW && w.is_focused().unwrap_or(true)) {
        return;
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.request_user_attention(Some(tauri::UserAttentionType::Informational));
    }
    if let Err(e) = app.notification().builder().title("Kun").body(line(why, arabic)).show() {
        tracing::debug!("no system notice: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_notice_speaks_the_persons_language_and_never_quotes_the_chat() {
        assert!(is_arabic("أصلح العنوان") && !is_arabic("fix the title"));
        for why in [Why::Asks, Why::Answered] {
            assert!(is_arabic(line(why, true)) && !is_arabic(line(why, false)));
        }
    }
}
