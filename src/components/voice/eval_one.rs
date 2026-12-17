//! `Kun --voice-eval --stream --one-session`: every clip through ONE conversation session, the languages alternating
//! (`ar, en, ar, en, ...`) with 1.5 s of silence after each clip, on the page language `--page` (default `en`). It
//! reports the words wrong of the whole stream against the same clips decoded one by one on their own page, and how many
//! final decodes ran in each language against how many clips there were in each. Only numbers and codes are printed.

use std::{collections::BTreeMap, path::PathBuf};

use serde_json::json;

use super::{
    clips::{self, Found},
    lang,
    run::{self, Opts},
    stream::Stream,
    wer, word_errors,
};
use crate::voice::audio;

/// Silence after each clip: longer than the conversation's pause, so every clip closes its own piece.
const GAP: usize = 24_000;

/// The clips with the Arabic and the English ones taking turns, Arabic first; what is left of the longer group follows.
pub(super) fn alternate(clips: &[Found]) -> Vec<&Found> {
    let (ar, en): (Vec<&Found>, Vec<&Found>) = clips.iter().partition(|c| c.tags.lang.hint() == "ar");
    let (mut ar, mut en) = (ar.into_iter(), en.into_iter());
    let mut out = Vec::new();
    loop {
        match (ar.next(), en.next()) {
            (None, None) => return out,
            (a, e) => out.extend(a.into_iter().chain(e)),
        }
    }
}

/// Words wrong, in percent, of `errors` over `words`.
pub(super) fn pct(errors: usize, words: usize) -> f64 {
    100.0 * wer(errors, words)
}

/// What one model's run found.
#[derive(Debug)]
pub(super) struct Result1 {
    pub(super) model: String,
    pub(super) page: &'static str,
    pub(super) order: Vec<&'static str>,
    pub(super) stream: (usize, usize),
    pub(super) matched: (usize, usize),
    pub(super) secs: f64,
    pub(super) decoded: BTreeMap<String, usize>,
    pub(super) refused: Vec<String>,
}

pub(super) fn render_text(version: &str, gpu: &str, hot: usize, r: &[Result1]) -> String {
    let mut lines = vec![format!("Kun {version} · one session · gpu {gpu} · {} · hotwords on ({hot}) · feed order: ar, en alternating, 1.5 s of silence after each", crate::voice::engine::limit_label())];
    for m in r {
        let count = |l: &str| m.order.iter().filter(|o| **o == l).count();
        let ran = |l: &str| m.decoded.get(l).copied().unwrap_or(0);
        lines.push(String::new());
        lines.push(format!("model {} · page {}", m.model, m.page));
        lines.push(format!("  the whole stream:   {:.1}% words wrong ({} of {}) · {:.2} s for the session", pct(m.stream.0, m.stream.1), m.stream.0, m.stream.1, m.secs));
        lines.push(format!("  the same clips one by one, each on its own page: {:.1}% words wrong ({} of {})", pct(m.matched.0, m.matched.1), m.matched.0, m.matched.1));
        lines.push(format!("  final decodes by language: ar {} for {} clips · en {} for {} clips", ran("ar"), count("ar"), ran("en"), count("en")));
        let others: Vec<String> = m.decoded.iter().filter(|(l, _)| !matches!(l.as_str(), "ar" | "en")).map(|(l, n)| format!("{l} {n}")).collect();
        if !others.is_empty() {
            lines.push(format!("  decoded in another language: {}", others.join(", ")));
        }
        lines.extend(m.refused.iter().map(|x| format!("  refused {x}")));
    }
    lines.join("\n")
}

fn render_json(version: &str, gpu: &str, r: &[Result1]) -> String {
    let models: Vec<_> = r
        .iter()
        .map(|m| {
            json!({
                "model": m.model, "page": m.page, "order": m.order,
                "stream": {"errors": m.stream.0, "words": m.stream.1, "wrong_pct": pct(m.stream.0, m.stream.1)},
                "matched": {"errors": m.matched.0, "words": m.matched.1, "wrong_pct": pct(m.matched.0, m.matched.1)},
                "secs": m.secs, "decoded": m.decoded, "refused": m.refused,
            })
        })
        .collect();
    serde_json::to_string_pretty(&json!({ "version": version, "gpu": gpu, "models": models })).unwrap_or_default()
}

/// One model: the whole stream, then the clips one by one.
fn one_model(o: &Opts, clips: &[Found], id: &str, path: PathBuf, words: &[String]) -> Result<Result1, String> {
    run::warm_up(id, &path)?;
    let page = o.page.unwrap_or("en");
    let mut stream = Stream::new(path, words, o.paced);
    let order = alternate(clips);
    let (mut feed, mut refs, mut refused) = (Vec::new(), Vec::new(), Vec::new());
    for c in &order {
        let read = clips::read_wav(&c.wav).map_err(|e| e.to_string()).and_then(|(s, rate)| audio::resample_to_16k(&s, rate).map_err(|e| e.to_string()));
        match read {
            Ok(pcm) => {
                feed.extend(pcm);
                feed.extend(std::iter::repeat_n(0.0, GAP));
                refs.push(c.reference.clone());
            }
            Err(why) => refused.push(format!("{}: {why}", c.name)),
        }
    }
    let heard = stream.run(page, &feed)?;
    let stream_score = word_errors(&refs.join(" "), &heard.finals.join(" "));
    let mut matched = (0, 0);
    for c in &order {
        let (samples, rate) = clips::read_wav(&c.wav).map_err(|e| e.to_string())?;
        match stream.decode(c.tags.lang.hint(), &samples, rate) {
            Ok((text, _)) => {
                let (e, w) = word_errors(&c.reference, &text);
                matched = (matched.0 + e, matched.1 + w);
            }
            Err(why) => refused.push(format!("{} one by one: {why}", c.name)),
        }
    }
    Ok(Result1 { model: id.to_owned(), page, order: order.iter().map(|c| c.tags.lang.hint()).collect(), stream: stream_score, matched, secs: heard.secs, decoded: heard.langs, refused })
}

/// Runs it and prints it; the exit code (0 done, 1 nothing to run).
pub(super) fn main(o: &Opts) -> i32 {
    let out = || -> Result<String, String> {
        let dir = o.dir.as_deref().map(str::trim).filter(|d| !d.is_empty()).map(PathBuf::from).or_else(clips::default_dir).ok_or("لا مجلد منزل · no home folder to look in")?;
        let found = clips::discover(&dir).map_err(|e| format!("تعذّرت قراءة {} · cannot read {}: {e}", dir.display(), dir.display()))?;
        if found.clips.is_empty() {
            return Err(run::nothing(&format!("لا مقاطع في {0} · no clips in {0}", dir.display()), &found.skipped));
        }
        let (ready, skipped) = run::ready_models(&o.models);
        let words = run::hotword_list(o);
        let mut results = Vec::new();
        for (m, path) in ready {
            results.push(one_model(o, &found.clips, m.id(), path, &words)?);
        }
        if results.is_empty() {
            return Err(run::nothing("لا نموذج اشتغل · no model could run", &skipped));
        }
        let (version, gpu) = (env!("CARGO_PKG_VERSION"), lang::gpu_label(o.cpu));
        Ok(if o.json { render_json(version, gpu, &results) } else { render_text(version, gpu, words.len(), &results) })
    };
    let result = out();
    crate::voice::engine::evict_all();
    match result {
        Ok(text) => {
            run::emit(&super::paced::attach(text, o.json), o.out.as_deref());
            0
        }
        Err(message) => {
            run::emit(&message, o.out.as_deref());
            1
        }
    }
}

#[cfg(test)]
#[path = "eval_one_test.rs"]
mod tests;
