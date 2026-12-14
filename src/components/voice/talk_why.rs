//! Why a turn of Kun's brain failed: one short code per cause, so a teammate can report it and the turn log can count it
//! (machine#216). The code is a word, never the words of a turn.

use std::time::Duration;

use crate::network::api::ApiError;

/// The cause of a failed turn. `code()` is what the person reads in brackets and what the turn log keeps.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Why {
    Offline,
    Timeout,
    NoToken,
    Unauthorized,
    Limited,
    Off,
    Cap,
    Billing,
    Invalid,
    Server,
    Empty,
}

impl Why {
    #[must_use]
    pub(super) fn code(self) -> &'static str {
        match self {
            Self::Offline => "offline",
            Self::Timeout => "timeout",
            Self::NoToken => "no_token",
            Self::Unauthorized => "unauthorized",
            Self::Limited => "limited",
            Self::Off => "off",
            Self::Cap => "cap",
            Self::Billing => "billing",
            Self::Invalid => "invalid",
            Self::Server => "server",
            Self::Empty => "empty",
        }
    }

    /// The cause behind a failed request to kun.
    #[must_use]
    pub(super) fn from_api(e: &ApiError) -> Self {
        match e {
            ApiError::NoToken => Self::NoToken,
            ApiError::Status { status: 401 | 403, .. } => Self::Unauthorized,
            ApiError::Status { status: 429, .. } => Self::Limited,
            ApiError::Status { .. } | ApiError::Decode(_) => Self::Server,
            ApiError::Transport(_) => Self::Offline,
            ApiError::Timeout(_) => Self::Timeout,
        }
    }

    /// The `reason` of an SSE `error` event; `model_error` and anything unknown is the server's.
    #[must_use]
    pub(super) fn from_reason(reason: &str) -> Self {
        match reason {
            "off" => Self::Off,
            "cap" => Self::Cap,
            "billing" => Self::Billing,
            "invalid" => Self::Invalid,
            _ => Self::Server,
        }
    }

    /// Whether asking again can help: only a failure of the road or of the server, never a refusal.
    #[must_use]
    pub(super) fn retryable(self) -> bool {
        matches!(self, Self::Offline | Self::Timeout | Self::Server)
    }

    fn sentence(self) -> (&'static str, &'static str) {
        match self {
            Self::Offline | Self::Timeout => ("No internet. I cannot reach Kun", "لا يوجد اتصال بالإنترنت. لا أستطيع الوصول إلى كن"),
            Self::NoToken | Self::Unauthorized => ("This computer is not signed in to Kun. Open Settings", "هذا الجهاز غير مسجّل في كن. افتح الإعدادات"),
            Self::Cap => ("Voice has reached this month's limit", "وصل الصوت إلى حد هذا الشهر"),
            Self::Limited => ("Too many requests. Try again in a minute", "طلبات كثيرة. حاول بعد دقيقة"),
            Self::Off | Self::Billing | Self::Invalid | Self::Server | Self::Empty => ("Kun's voice is not answering right now", "صوت كن لا يرد الآن"),
        }
    }
}

/// A first try that already took this long is not asked again: the person has waited enough to be told.
const RETRY_WITHIN: Duration = Duration::from_secs(5);

/// A turn that failed is retried once, after a short wait, when nobody heard anything yet, the turn is still wanted and
/// the first try failed quickly (`took`): a try that used up the whole time limit is not doubled.
#[must_use]
pub(super) fn should_retry(first: Why, cancelled: bool, took: Duration) -> bool {
    first.retryable() && !cancelled && took < RETRY_WITHIN
}

/// What the person sees when nobody could answer: the sentence in their language, then the other, then the code.
#[must_use]
pub(super) fn failure_text(lang: &str, why: Why) -> String {
    let (en, ar) = why.sentence();
    let (first, second) = if lang == "ar" { (ar, en) } else { (en, ar) };
    format!("{first} · {second} ({})", why.code())
}

#[cfg(test)]
#[path = "talk_why_test.rs"]
mod tests;
