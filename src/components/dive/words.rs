//! The pill's words, in the person's language.

use super::{board::State, types::Phase};
use crate::computer::{NO_ANSWER, Question, Reason};

/// What the pill draws.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct View {
    pub(super) text: String,
    /// The button that says yes, only with a question.
    pub(super) yes: Option<&'static str>,
    /// No, or Stop.
    pub(super) no: Option<&'static str>,
    pub(super) rtl: bool,
}

const TEXT_MAX: usize = 160;

fn short(text: &str) -> String {
    if text.chars().count() > TEXT_MAX { text.chars().take(TEXT_MAX).chain(['…']).collect() } else { text.to_owned() }
}

/// `None`: no pill.
pub(super) fn view(state: &State, question: Option<&Question>, ar: bool) -> Option<View> {
    let pick = |en: &'static str, arabic: &'static str| if ar { arabic } else { en };
    if let Some(q) = question {
        return Some(View { text: ask(q, ar), yes: Some(pick("Allow", "اسمح")), no: Some(pick("No", "لا")), rtl: ar });
    }
    let stop = Some(pick("Stop", "إيقاف"));
    let (text, no) = match state {
        State::Idle => return None,
        State::Listening => (pick("Listening. Let go of fn when you finish.", "أستمع. ارفع إصبعك عن fn عندما تنتهي.").to_owned(), None),
        State::Hearing => (pick("Writing down what you said…", "أكتب ما قلته…").to_owned(), stop),
        State::Working(t) if t.is_empty() => (pick("Thinking…", "أفكر…").to_owned(), stop),
        State::Working(t) => (short(t), stop),
        State::Ended(phase, t) => (end(*phase, t, ar), None),
    };
    Some(View { text, yes: None, no, rtl: ar })
}

fn end(phase: Phase, text: &str, ar: bool) -> String {
    let word = match (phase, ar) {
        (Phase::Stopped, false) => return "Stopped.".to_owned(),
        (Phase::Stopped, true) => return "توقفت.".to_owned(),
        (Phase::Declined, false) if text.ends_with(NO_ANSWER) => return "Nobody answered, so I stopped. Ask again when you are here.".to_owned(),
        (Phase::Declined, true) if text.ends_with(NO_ANSWER) => return "لم يجب أحد، فتوقفت. اطلب مرة أخرى عندما تكون هنا.".to_owned(),
        (Phase::Declined, false) => return "All right, I did not do it.".to_owned(),
        (Phase::Declined, true) => return "حسنًا، لم أفعل ذلك.".to_owned(),
        (Phase::Failed, false) => "That did not work",
        (Phase::Failed, true) => "لم ينجح ذلك",
        (_, false) => "Done",
        (_, true) => "تم",
    };
    match (text.trim(), phase) {
        ("", _) => format!("{word}."),
        (t, Phase::Failed) => short(&format!("{word}: {t}")),
        (t, _) => short(t),
    }
}

fn ask(q: &Question, ar: bool) -> String {
    match (q, ar) {
        (Question::Apps { names, more }, false) => format!("May Kun use {}{}?", names.join(", "), if *more { ", what you copied and the system's shortcuts" } else { "" }),
        (Question::Apps { names, more }, true) => format!("هل تسمح لكن باستخدام {}{}؟", names.join("، "), if *more { " وما نسخته واختصارات النظام" } else { "" }),
        (Question::Screen, false) => "May Kun use your mouse and keyboard?".to_owned(),
        (Question::Screen, true) => "هل تسمح لكن باستخدام الفأرة ولوحة المفاتيح؟".to_owned(),
        (Question::Act { app, reason, quote }, _) => {
            let what = matter(*reason, ar);
            let quote = if quote.is_empty() { String::new() } else { format!(" «{quote}»") };
            short(&if ar { format!("{app}:{quote} {what}. هل أكمل؟") } else { format!("{app}:{quote} {what}. Go on?") })
        }
    }
}

const fn matter(r: Reason, ar: bool) -> &'static str {
    match (r, ar) {
        (Reason::Send, false) => "sends something",
        (Reason::Send, true) => "يرسل شيئًا",
        (Reason::Delete, false) => "deletes something",
        (Reason::Delete, true) => "يحذف شيئًا",
        (Reason::Pay, false) => "pays or orders",
        (Reason::Pay, true) => "يدفع أو يطلب",
        (Reason::SignIn, false) => "is about signing in",
        (Reason::SignIn, true) => "يخص تسجيل الدخول",
        (Reason::Allow, false) => "allows or installs something",
        (Reason::Allow, true) => "يسمح بشيء أو يثبّته",
        (Reason::Confirm, false) => "confirms something",
        (Reason::Confirm, true) => "يؤكد شيئًا",
        (Reason::Close, false) => "closes something",
        (Reason::Close, true) => "يغلق شيئًا",
        (Reason::LineBreak, false) => "has a line break, which may send it",
        (Reason::LineBreak, true) => "فيه سطر جديد، وقد يرسله",
        (Reason::Submit, false) => "may submit what you see",
        (Reason::Submit, true) => "قد يرسل ما تراه",
        (Reason::Unknown, false) => "has no name, so I cannot tell what it does",
        (Reason::Unknown, true) => "لا اسم له، فلا أعرف ما يفعله",
    }
}

#[cfg(test)]
#[path = "words_test.rs"]
mod tests;
