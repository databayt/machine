//! `Kun --voice-eval --lang-probe`: how the speech engine behaves when the page's language is wrong. Every clip is decoded
//! three ways with the eval's hotword prompt (forced `en`, forced `ar`, detected), one pass each, and the decoder's
//! confidence (`engine::Heard`) is set against what the clip really is. It also holds the `--page` and `--cut` flag
//! checks. Only numbers and language codes are kept or printed: never the words of a clip or of a decode.

use std::path::{Path, PathBuf};
use std::time::Instant;

use serde::Serialize;

use super::{
    Lang,
    clips::{self, Found, Skip},
    report::count,
    run::{self, Opts},
    wer, word_errors,
};
use crate::voice::{audio, engine, hotwords};

/// `--cut`: a positive number of seconds.
pub(super) fn parse_cut(raw: &str) -> Result<f64, String> {
    raw.parse::<f64>().ok().filter(|s| s.is_finite() && *s > 0.0).ok_or_else(|| "--cut يحتاج ثواني موجبة · --cut needs a positive number of seconds".to_owned())
}

/// `--page`: the page language the eval pretends to be on.
pub(super) fn parse_page(raw: &str) -> Result<&'static str, String> {
    match raw {
        "ar" => Ok("ar"),
        "en" => Ok("en"),
        _ => Err("--page يقبل ar أو en · --page takes ar or en".to_owned()),
    }
}

/// Flags that make no sense together.
pub(super) fn check(o: &Opts) -> Result<(), String> {
    if o.cut.is_some() && !o.lang_probe {
        return Err("--cut يحتاج --lang-probe · --cut needs --lang-probe".to_owned());
    }
    if o.lang_probe && (o.stream || o.page.is_some() || o.latency) {
        return Err("--lang-probe لا يجتمع مع --stream أو --page أو --latency · --lang-probe does not combine with --stream, --page or --latency".to_owned());
    }
    Ok(())
}

/// The language the page hands the decoder: `--page` when given, else the clip's own.
pub(super) fn page_hint(page: Option<&'static str>, clip: Lang) -> &'static str {
    page.unwrap_or_else(|| clip.hint())
}

/// Keeps the first `secs` seconds of `samples`.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
pub(super) fn cut_samples(samples: &mut Vec<f32>, rate: u32, secs: f64) {
    samples.truncate((secs * f64::from(rate)) as usize);
}

/// A forced decode.
#[derive(Debug, Clone, Serialize)]
pub(super) struct Leg {
    pub(super) conf: f32,
    pub(super) ms: u64,
    pub(super) wrong_pct: Option<f64>,
}

/// The detecting decode: the language it named, too.
#[derive(Debug, Clone, Serialize)]
pub(super) struct Detect {
    pub(super) lang: String,
    pub(super) conf: f32,
    pub(super) ms: u64,
    pub(super) wrong_pct: Option<f64>,
}

/// One clip, three decodes.
#[derive(Debug, Clone, Serialize)]
pub(super) struct ProbeRow {
    pub(super) clip: String,
    /// `ar`, `en` or `mixed`.
    pub(super) group: &'static str,
    /// The language the clip is dictated in (`mixed` is Arabic): the right answer for `detect`.
    pub(super) own: &'static str,
    pub(super) secs: f64,
    pub(super) en: Leg,
    pub(super) ar: Leg,
    pub(super) detect: Detect,
}

/// min, median and max of some confidences.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub(super) struct Stats {
    pub(super) min: f32,
    pub(super) median: f32,
    pub(super) max: f32,
}

pub(super) fn stats(mut v: Vec<f32>) -> Stats {
    v.sort_by(f32::total_cmp);
    let n = v.len();
    let median = match n {
        0 => 0.0,
        _ if n % 2 == 1 => v[n / 2],
        _ => f32::midpoint(v[n / 2 - 1], v[n / 2]),
    };
    Stats { min: v.first().copied().unwrap_or(0.0), median, max: v.last().copied().unwrap_or(0.0) }
}

/// One clip language group: the right-language forced decode against the wrong-language one.
#[derive(Debug, Clone, Serialize)]
pub(super) struct Group {
    /// `ar`, `en` or `mixed`.
    pub(super) lang: &'static str,
    pub(super) clips: usize,
    pub(super) matching: Stats,
    pub(super) other: Stats,
    /// Clips where `detect` named the clip's own language.
    pub(super) detect_right: usize,
}

pub(super) fn summarize(rows: &[ProbeRow]) -> Vec<Group> {
    ["ar", "en", "mixed"]
        .into_iter()
        .filter_map(|group| {
            let sel: Vec<&ProbeRow> = rows.iter().filter(|r| r.group == group).collect();
            let conf = |r: &ProbeRow, own: bool| if (r.own == "en") == own { r.en.conf } else { r.ar.conf };
            (!sel.is_empty()).then(|| Group {
                lang: group,
                clips: sel.len(),
                matching: stats(sel.iter().map(|r| conf(r, true)).collect()),
                other: stats(sel.iter().map(|r| conf(r, false)).collect()),
                detect_right: sel.iter().filter(|r| r.detect.lang == r.own).count(),
            })
        })
        .collect()
}

/// A clip a decode refused (no words, only the reason).
#[derive(Debug, Clone, Serialize)]
pub(super) struct Refused {
    pub(super) clip: String,
    pub(super) reason: String,
}

#[derive(Debug, Serialize)]
pub(super) struct ModelProbe {
    pub(super) model: String,
    pub(super) rows: Vec<ProbeRow>,
    pub(super) groups: Vec<Group>,
    pub(super) refused: Vec<Refused>,
}

#[derive(Debug, Serialize)]
pub(super) struct Probe {
    pub(super) version: &'static str,
    pub(super) folder: String,
    pub(super) hotwords: bool,
    pub(super) hotword_count: usize,
    pub(super) cut_secs: Option<f64>,
    pub(super) models: Vec<ModelProbe>,
    pub(super) models_skipped: Vec<Skip>,
}

fn pct(w: Option<f64>) -> String {
    w.map_or_else(|| "-".to_owned(), |p| format!("{p:.1}"))
}

fn stat_text(s: Stats) -> String {
    format!("{:.3} / {:.3} / {:.3}", s.min, s.median, s.max)
}

pub(super) fn render_text(p: &Probe) -> String {
    let cut = p.cut_secs.map_or_else(String::new, |s| format!(" · first {s} s of each clip"));
    let hot = if p.hotwords { format!("hotwords on ({})", p.hotword_count) } else { "hotwords off".to_owned() };
    let mut lines = vec![format!("Kun {} · language probe · {hot}{cut} · {}", p.version, p.folder)];
    for m in &p.models {
        lines.push(String::new());
        lines.push(format!("model {}", m.model));
        lines.push(format!(
            "{:<15} {:>5}   {:>15}{:>6}{:>8}   {:>15}{:>6}{:>8}   {:>12}{:>6}{:>6}{:>8}",
            "clip", "secs", "forced en: conf", "ms", "wrong%", "forced ar: conf", "ms", "wrong%", "detect: lang", "conf", "ms", "wrong%"
        ));
        for r in &m.rows {
            lines.push(format!(
                "{:<15} {:>5.1}   {:>15.3}{:>6}{:>8}   {:>15.3}{:>6}{:>8}   {:>12}{:>6.3}{:>6}{:>8}",
                r.clip, r.secs, r.en.conf, r.en.ms, pct(r.en.wrong_pct), r.ar.conf, r.ar.ms, pct(r.ar.wrong_pct),
                r.detect.lang, r.detect.conf, r.detect.ms, pct(r.detect.wrong_pct)
            ));
        }
        lines.push(String::new());
        lines.push("confidence, min / median / max, of the forced decode in the clip's own language against the other one:".to_owned());
        for g in &m.groups {
            lines.push(format!(
                "  {:<6} {} clips · own {} · other {} · detect named the own language {} of {}",
                g.lang, g.clips, stat_text(g.matching), stat_text(g.other), g.detect_right, g.clips
            ));
        }
        lines.extend(m.refused.iter().map(|x| format!("  refused {}: {}", x.clip, x.reason)));
    }
    lines.extend(p.models_skipped.iter().map(|s| format!("model skipped {}: {}", s.name, s.reason)));
    lines.join("\n")
}

pub(super) fn render_json(p: &Probe) -> String {
    serde_json::to_string_pretty(p).unwrap_or_else(|e| format!("{{\"error\":\"{e}\"}}"))
}

/// One pass, timed. The decode's text is scored by the caller and goes no further.
fn decode(path: &Path, pcm: &[f32], lang: Option<&str>, prompt: &str) -> Result<(engine::Heard, u64), String> {
    let started = Instant::now();
    let heard = engine::probe_blocking(path, pcm, lang, prompt).map_err(|e| e.to_string())?;
    Ok((heard, u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)))
}

/// The eval's own measure against the reference; none once the audio was cut.
fn wrong(o: &Opts, c: &Found, heard: &engine::Heard) -> Option<f64> {
    o.cut.is_none().then(|| {
        let (errors, words) = word_errors(&c.reference, &heard.text);
        100.0 * wer(errors, words)
    })
}

fn probe_clip(o: &Opts, c: &Found, path: &Path, prompt: &str) -> Result<ProbeRow, String> {
    let (mut samples, rate) = clips::read_wav(&c.wav).map_err(|e| e.to_string())?;
    if let Some(secs) = o.cut {
        cut_samples(&mut samples, rate, secs);
    }
    let secs = count(samples.len()) / f64::from(rate);
    let bytes: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
    let pcm = audio::prepare(&bytes, rate).map_err(|e| e.to_string())?;
    let leg = |lang: &str| -> Result<Leg, String> {
        let (h, ms) = decode(path, &pcm, Some(lang), prompt)?;
        Ok(Leg { conf: h.conf, ms, wrong_pct: wrong(o, c, &h) })
    };
    let (en, ar) = (leg("en")?, leg("ar")?);
    let (h, ms) = decode(path, &pcm, None, prompt)?;
    let detect = Detect { lang: h.lang.clone(), conf: h.conf, ms, wrong_pct: wrong(o, c, &h) };
    Ok(ProbeRow { clip: c.name.clone(), group: c.tags.lang.as_str(), own: c.tags.lang.hint(), secs, en, ar, detect })
}

fn probe_model(o: &Opts, clips: &[Found], id: &str, path: &Path, prompt: &str) -> Result<ModelProbe, String> {
    run::warm_up(id, path)?;
    let (mut rows, mut refused) = (Vec::new(), Vec::new());
    for c in clips {
        match probe_clip(o, c, path, prompt) {
            Ok(r) => rows.push(r),
            Err(reason) => refused.push(Refused { clip: c.name.clone(), reason }),
        }
    }
    let groups = summarize(&rows);
    Ok(ModelProbe { model: id.to_owned(), rows, groups, refused })
}

fn probe_all(o: &Opts) -> Result<Probe, String> {
    let dir = o.dir.as_deref().map(str::trim).filter(|d| !d.is_empty()).map(PathBuf::from).or_else(clips::default_dir).ok_or("لا مجلد منزل · no home folder to look in")?;
    let found = clips::discover(&dir).map_err(|e| format!("تعذّرت قراءة {} · cannot read {}: {e}", dir.display(), dir.display()))?;
    if found.clips.is_empty() {
        return Err(run::nothing(&format!("لا مقاطع في {0} · no clips in {0}", dir.display()), &found.skipped));
    }
    let (ready, mut models_skipped) = run::ready_models(&o.models);
    let words = run::hotword_list(o);
    let prompt = hotwords::build_prompt(&words);
    let mut models = Vec::new();
    for (m, path) in ready {
        match probe_model(o, &found.clips, m.id(), &path, &prompt) {
            Ok(p) => models.push(p),
            Err(reason) => models_skipped.push(Skip { name: m.id().to_owned(), reason }),
        }
    }
    if models.is_empty() {
        return Err(run::nothing("لا نموذج اشتغل · no model could run", &models_skipped));
    }
    Ok(Probe { version: env!("CARGO_PKG_VERSION"), folder: dir.display().to_string(), hotwords: o.hotwords, hotword_count: words.len(), cut_secs: o.cut, models, models_skipped })
}

/// Runs the probe and prints it; the exit code (0 done, 1 nothing to probe).
pub(super) fn main(o: &Opts) -> i32 {
    let result = probe_all(o);
    engine::evict_all();
    match result {
        Ok(p) => {
            run::emit(&if o.json { render_json(&p) } else { render_text(&p) }, o.out.as_deref());
            0
        }
        Err(message) => {
            run::emit(&message, o.out.as_deref());
            1
        }
    }
}

#[cfg(test)]
#[path = "eval_lang_test.rs"]
mod tests;
