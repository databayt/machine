//! Fixing speech-recognition errors in a dictation.

use tokio::sync::oneshot;

use crate::{
    brain::{Brain, ladder::rung_error_text},
    driver::{self, DriverKind, Event, PermissionMode},
    pack::{self, DataClass},
    profile,
    settings,
};

use super::refine::refine_job_id;
use super::running::{build_job, register};
use super::session::department_for;

/// The longest dictation `voice_clean` will touch.
pub(super) const CLEAN_MAX_CHARS: usize = 2000;

/// How long `voice_clean` may take: past it the raw text stands.
const CLEAN_SECS: u32 = 10;

/// How many hotwords the correction prompt names.
const CLEAN_WORDS: usize = 60;

/// Whether `voice_clean` may read `text` at all: a private department's text never leaves the
/// person's own Claude path, a free route is never asked, and the text must be 1..=2000 characters.
pub(super) fn clean_allowed(pack_class: DataClass, route: Brain, text: &str) -> bool {
    let n = text.trim().chars().count();
    pack_class != DataClass::Private && !route.is_free() && (1..=CLEAN_MAX_CHARS).contains(&n)
}

/// The correction brief: fix recognition errors, change nothing else, spell the hotwords exactly.
pub(super) fn clean_prompt(text: &str, words: &[String]) -> String {
    let names = words.iter().take(CLEAN_WORDS).map(String::as_str).collect::<Vec<_>>().join(", ");
    format!(
        "Fix speech-recognition errors only. Keep the speaker's words, language and order; never rephrase, add or answer. Spell these names exactly when meant: {names}. Reply with the corrected text only.\n\n{text}"
    )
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

/// The corrected dictation for `voice_clean`, or `None` when the raw text stands.
pub(super) async fn clean(text: String, department: Option<String>) -> Option<String> {
    let settings = settings::load().ok()?;
    let resolved = profile::current().ok()?;
    let department = department_for(&resolved.profile, &settings.department, department.as_deref());
    let brain = settings.brain;
    if brain.is_free() || text.trim().is_empty() || text.trim().chars().count() > CLEAN_MAX_CHARS {
        return None;
    }
    let dept = department.clone();
    let (cwd, words) = tokio::task::spawn_blocking(move || {
        let kun = pack::kun_dir().ok()?;
        if !clean_allowed(pack::meta_in(&kun, &dept).ok()?.data, brain, "x") {
            return None;
        }
        let cwd = if resolved.explicit {
            pack::workspace(&resolved.profile).ok()?.dir
        } else {
            pack::workdir(&dept).ok()?
        };
        let home = match std::env::var_os("KUN_HOME") {
            Some(p) if !p.is_empty() => std::path::PathBuf::from(p),
            _ => dirs::home_dir()?.join(".kun"),
        };
        let vocab = crate::voice::hotwords::load_vocab(&home);
        Some((cwd.display().to_string(), crate::voice::hotwords::hotword_list(&vocab, Some(&dept))))
    })
    .await
    .ok()??;
    let extras = ["--model", "haiku", "--effort", "low"].map(str::to_owned).to_vec();
    let mut job = build_job(&refine_job_id(), DriverKind::Claude, clean_prompt(text.trim(), &words), cwd, None, extras, Vec::new()).ok()?;
    job.timeout_secs = Some(CLEAN_SECS);
    job.permission_mode = PermissionMode::Plan;
    let (tx, rx) = oneshot::channel();
    let _registration = register(&job.job_id, tx).ok()?;
    let (mut streamed, mut result, mut failed) = (String::new(), None, false);
    let outcome = {
        let emit = |event: Event| match event {
            Event::Text { text } => streamed.push_str(&text),
            Event::Done { ok: false, .. } | Event::Error { .. } => failed = true,
            Event::Done { result: r, .. } => result = r,
            _ => {}
        };
        tokio::select! {
            r = tokio::time::timeout(std::time::Duration::from_secs(u64::from(CLEAN_SECS)), driver::run(&job, emit)) => Some(r),
            _ = rx => None,
        }
    };
    if failed || !matches!(outcome, Some(Ok(Ok(())))) {
        return None;
    }
    let answer = result.as_deref().filter(|r| !r.trim().is_empty()).unwrap_or(&streamed);
    clean_guard(&text, answer)
}
