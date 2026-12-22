//! `Kun --voice-eval --clean haiku|sonnet FILE [--runs 3] [--show] [--out FILE]`: what the cleanup does to real decodes.
//! FILE is what `--heard` wrote: for each clip what was said and what the speech model wrote. Every line goes to the
//! person's own Claude as the app sends it (the same brief, names and check, `cleanup.rs`), on a process started
//! [`LEAD`] earlier, as a held key starts it. No microphone and no speech model.
//!
//! Printed for each language: words wrong as heard, as the model answered, and after the check; then how many answers left
//! the speaker's language, how many changes were kept and refused, and the time from question to answer. `--show` prints
//! the sentences too, so keep that output out of git.

use std::{fmt::Write as _, path::PathBuf, sync::Arc, time::{Duration, Instant}};

use super::{one::pct, parse_tags, run, word_errors};
use crate::{
    driver::warm::Warm,
    voice::{cleanup, hotwords, lexicon_load, queries::kun_home, turnlog::percentile},
};

const USAGE: &str = "الاستخدام · usage: Kun --voice-eval --clean haiku|sonnet HEARD_FILE [--runs N] [--show] [--out FILE]";
/// How long the process has before the question: a short dictation.
const LEAD: Duration = Duration::from_millis(2_500);
/// Questions at once: more would measure this computer, not the model.
const AT_ONCE: usize = 4;

/// One clip of a `--heard` file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Heard {
    pub(super) clip: String,
    pub(super) lang: &'static str,
    pub(super) said: String,
    pub(super) wrote: String,
}

/// The clips of a `--heard` file; a block that is not whole is left out.
pub(super) fn parse(raw: &str) -> Vec<Heard> {
    let lines: Vec<&str> = raw.lines().collect();
    lines
        .windows(3)
        .filter_map(|w| {
            let clip = w[0].split(" [").next()?.trim();
            let (said, wrote) = (w[1].strip_prefix("  - ")?, w[2].strip_prefix("  + ")?);
            Some(Heard { clip: clip.to_owned(), lang: parse_tags(clip).ok()?.lang.as_str(), said: said.to_owned(), wrote: wrote.to_owned() })
        })
        .collect()
}

#[derive(Debug, PartialEq, Eq)]
pub(super) struct Opts {
    pub(super) model: String,
    pub(super) file: PathBuf,
    pub(super) runs: usize,
    pub(super) show: bool,
    pub(super) out: Option<PathBuf>,
}

pub(super) fn parse_opts(args: &[String]) -> Result<Opts, String> {
    let (mut model, mut file, mut runs, mut show, mut out) = (None, None, 3, false, None);
    let mut it = args.iter();
    while let Some(a) = it.next() {
        let mut value = || it.next().cloned().ok_or(format!("{a} needs a value"));
        match a.as_str() {
            "--clean" => model = Some(value()?).filter(|m| matches!(m.as_str(), "haiku" | "sonnet")),
            "--runs" => runs = value()?.parse().ok().filter(|n| (1..=10).contains(n)).ok_or("--runs takes 1 to 10")?,
            "--out" => out = Some(PathBuf::from(value()?)),
            "--show" => show = true,
            f if !f.starts_with("--") && file.is_none() => file = Some(PathBuf::from(f)),
            other => return Err(format!("unknown option {other}")),
        }
    }
    Ok(Opts { model: model.ok_or("--clean takes haiku or sonnet")?, file: file.ok_or("no --heard file named")?, runs, show, out })
}

/// What one question gave.
struct Row {
    heard: Heard,
    answer: Option<String>,
    checked: Option<cleanup::Checked>,
    ms: u32,
}

#[derive(Default)]
struct Sum {
    words: usize,
    heard: usize,
    answer: usize,
    checked: usize,
}

fn sums(rows: &[Row], lang: &str) -> Sum {
    let mut s = Sum::default();
    for r in rows.iter().filter(|r| lang == "all" || r.heard.lang == lang) {
        let wrong = |t: &str| word_errors(&r.heard.said, t).0;
        s.words += word_errors(&r.heard.said, "").1;
        s.heard += wrong(&r.heard.wrote);
        // As the app does it: nothing usable leaves the words as they were heard.
        s.answer += wrong(r.answer.as_deref().unwrap_or(&r.heard.wrote));
        s.checked += wrong(r.checked.as_ref().map_or(&r.heard.wrote, |c| &c.text));
    }
    s
}

fn render(o: &Opts, rows: &[Row]) -> String {
    let mut out = format!("cleanup by {} · {} questions, {} runs · process started {} ms before\nwords wrong %   as heard   the answer   after the check\n", o.model, rows.len(), o.runs, LEAD.as_millis());
    for lang in ["ar", "en", "mixed", "all"] {
        let s = sums(rows, lang);
        if s.words > 0 {
            let _ = writeln!(out, "{lang:<14}{:>10.1}{:>13.1}{:>18.1}", pct(s.heard, s.words), pct(s.answer, s.words), pct(s.checked, s.words));
        }
    }
    let answered: Vec<&Row> = rows.iter().filter(|r| r.answer.is_some()).collect();
    let (kept, refused) = rows.iter().filter_map(|r| r.checked.as_ref()).fold((0, 0), |(k, f), c| (k + c.kept, f + c.refused));
    let whole = answered.iter().filter(|r| r.checked.is_none()).count();
    let mut ms: Vec<u32> = answered.iter().map(|r| r.ms).collect();
    ms.sort_unstable();
    let _ = writeln!(out, "no answer {} · answers refused whole {whole} · changes kept {kept}, refused {refused}", rows.len() - answered.len());
    let _ = write!(out, "question to answer: p50 {} ms · p90 {} ms · max {} ms", percentile(&ms, 50).unwrap_or(0), percentile(&ms, 90).unwrap_or(0), ms.last().copied().unwrap_or(0));
    if o.show {
        for r in rows {
            let _ = write!(out, "\n{}\n  - {}\n  + {}\n  ? {}\n  = {}", r.heard.clip, r.heard.said, r.heard.wrote, r.answer.as_deref().unwrap_or("(none)"), r.checked.as_ref().map_or("(as heard)".to_owned(), |c| format!("{} [{} kept, {} refused]", c.text, c.kept, c.refused)));
        }
    }
    out
}

async fn measure(o: &Opts, heard: Vec<Heard>) -> Vec<Row> {
    let vocab = kun_home().map(|d| hotwords::load_vocab(&d)).unwrap_or_default();
    let lex = lexicon_load::current();
    let words = Arc::new(hotwords::hotword_list_with(&vocab, &hotwords::Scope::default(), &lex));
    let names = Arc::new(cleanup::names(&lex));
    let gate = Arc::new(tokio::sync::Semaphore::new(AT_ONCE));
    let mut jobs = Vec::new();
    for h in (0..o.runs).flat_map(|_| heard.clone()) {
        let (gate, words, names, model) = (Arc::clone(&gate), Arc::clone(&words), Arc::clone(&names), o.model.clone());
        jobs.push(tokio::spawn(async move {
            let _turn = gate.acquire_owned().await;
            let warm = Warm::start(&model, cleanup::SYSTEM).ok();
            tokio::time::sleep(LEAD).await;
            let began = Instant::now();
            let answer = cleanup::ask(warm, &model, &cleanup::prompt(&h.wrote, &words)).await;
            let ms = u32::try_from(began.elapsed().as_millis()).unwrap_or(u32::MAX);
            let checked = answer.as_deref().and_then(|a| cleanup::check(&h.wrote, a, &names));
            Row { heard: h, answer, checked, ms }
        }));
    }
    let mut rows = Vec::new();
    for j in jobs {
        rows.extend(j.await);
    }
    rows
}

/// Runs the arm; the exit code.
pub(super) fn main(args: &[String]) -> i32 {
    let o = match parse_opts(args) {
        Ok(o) => o,
        Err(why) => {
            eprintln!("{why}\n{USAGE}");
            return 2;
        }
    };
    let heard = std::fs::read_to_string(&o.file).map(|s| parse(&s)).unwrap_or_default();
    if heard.is_empty() {
        run::emit("لا شيء للتقييم · nothing to score: the file holds no clip", o.out.as_deref());
        return 1;
    }
    let Ok(rt) = tokio::runtime::Builder::new_multi_thread().enable_all().build() else { return 1 };
    let rows = rt.block_on(measure(&o, heard));
    run::emit(&render(&o, &rows), o.out.as_deref());
    0
}

#[cfg(test)]
#[path = "eval_clean_test.rs"]
mod tests;
