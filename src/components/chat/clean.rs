//! Fixing speech-recognition errors in a dictation.

use tokio::sync::oneshot;

use crate::{
    model::{Brain, ladder::rung_error_text},
    pack::{self, DataClass},
    profile,
    settings,
    voice::cleanup,
};

#[cfg(test)]
pub(super) use crate::voice::cleanup::prompt as clean_prompt;

use super::refine::refine_job_id;
use super::running::register;
use super::session::department_for;

/// The longest dictation `voice_clean` will touch.
pub(super) const CLEAN_MAX_CHARS: usize = 2000;

/// Whether `voice_clean` may read `text` at all: a private department's text never leaves the
/// person's own Claude path, a free route is never asked, and the text must be 1..=2000 characters.
pub(super) fn clean_allowed(pack_class: DataClass, route: Brain, text: &str) -> bool {
    let n = text.trim().chars().count();
    pack_class != DataClass::Private && !route.is_free() && (1..=CLEAN_MAX_CHARS).contains(&n)
}

/// The rewrite guard: the model's answer, trimmed, when its length is within half to one and a half
/// times the input's (in characters); `None` for an empty answer or a rewrite.
pub(super) fn clean_guard(input: &str, output: &str) -> Option<String> {
    let out = output.trim();
    let (i, o) = (input.trim().chars().count(), out.chars().count());
    if i == 0 || o == 0 || o * 2 < i || o * 2 > i * 3 || rung_error_text(out) {
        return None;
    }
    Some(out.to_owned())
}

/// What a cleanup needs, or `None` when this department or brain may not have one: the words the brief names, and every name
/// the lexicon knows.
async fn allowed(department: Option<String>) -> Option<(Vec<String>, cleanup::Names)> {
    let settings = settings::load().ok()?;
    let resolved = profile::current().ok()?;
    let dept = department_for(&resolved.profile, &settings.department, department.as_deref());
    let brain = settings.brain;
    tokio::task::spawn_blocking(move || {
        let kun = pack::kun_dir().ok()?;
        if !clean_allowed(pack::meta_in(&kun, &dept).ok()?.data, brain, "x") {
            return None;
        }
        let home = match std::env::var_os("KUN_HOME") {
            Some(p) if !p.is_empty() => std::path::PathBuf::from(p),
            _ => dirs::home_dir()?.join(".kun"),
        };
        let vocab = crate::voice::hotwords::load_vocab(&home);
        // The same names the speech roads use: products, people and clients lead (voice/lexicon.rs).
        let lex = crate::voice::lexicon_load::current();
        let scope = crate::voice::hotwords::Scope { department: Some(&dept), ..Default::default() };
        Some((crate::voice::hotwords::hotword_list_with(&vocab, &scope, &lex), cleanup::names(&lex)))
    })
    .await
    .ok()?
}

/// Starts the person's Claude for the dictation that has begun, when its department may have a cleanup (`voice/cleanup.rs`).
pub(super) async fn ready(department: Option<String>) {
    if allowed(department).await.is_some() {
        cleanup::ready();
    }
}

/// The corrected dictation for `voice_clean`, or `None` when the raw text stands.
pub(super) async fn clean(text: String, department: Option<String>) -> Option<String> {
    let text = text.trim();
    if text.is_empty() || text.chars().count() > CLEAN_MAX_CHARS {
        return None;
    }
    let (words, names) = allowed(department).await?;
    // The registration keeps the app marked busy and lets a stop end it.
    let job_id = refine_job_id();
    let (tx, rx) = oneshot::channel();
    let _registration = register(&job_id, tx).ok()?;
    let answer = tokio::select! {
        a = cleanup::answer(text, &words) => a?,
        _ = rx => return None,
    };
    let checked = cleanup::check(text, &clean_guard(text, &answer)?, &names)?;
    if checked.refused > 0 {
        tracing::debug!("voice cleanup: {} kept, {} refused", checked.kept, checked.refused);
    }
    Some(checked.text)
}
