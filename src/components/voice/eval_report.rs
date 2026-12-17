//! The scorecard's numbers and how they print: one `ClipScore` per clip and model, pooled into rows (model by tag
//! group), the names block, and the text and JSON renderings. Pure.

use serde::Serialize;

use super::{Tags, NameTally, clips::Skip, name_tallies, word_errors};

/// The tag groups of the table, in print order. A clip is in its language group, in `noisy` when tagged so, and in `ALL`.
pub(super) const GROUPS: [&str; 5] = ["ar", "en", "mixed", "noisy", "ALL"];

/// Who a score belongs to.
pub(super) struct Who<'a> {
    pub(super) clip: &'a str,
    pub(super) model: &'a str,
    pub(super) tags: Tags,
}

/// One clip through one model.
#[derive(Debug, Clone, Serialize)]
pub(super) struct ClipScore {
    pub(super) clip: String,
    pub(super) model: String,
    pub(super) lang: &'static str,
    pub(super) noisy: bool,
    pub(super) ref_words: usize,
    pub(super) errors: usize,
    pub(super) audio_secs: f64,
    pub(super) decode_secs: f64,
    pub(super) hypothesis: String,
    /// Why the path refused the clip (it is then scored as all words deleted).
    pub(super) refused: Option<String>,
    pub(super) names: Vec<NameTally>,
}

impl ClipScore {
    /// A clip the path answered.
    pub(super) fn scored(who: &Who<'_>, reference: &str, hypothesis: &str, audio_secs: f64, decode_secs: f64, names: &[String]) -> Self {
        let (errors, ref_words) = word_errors(reference, hypothesis);
        Self {
            clip: who.clip.to_owned(),
            model: who.model.to_owned(),
            lang: who.tags.lang.as_str(),
            noisy: who.tags.noisy,
            ref_words,
            errors,
            audio_secs,
            decode_secs,
            hypothesis: hypothesis.to_owned(),
            refused: None,
            names: name_tallies(reference, hypothesis, names),
        }
    }

    /// A clip the path refused (silence, too short, a failed decode): every reference word deleted, and it stays in the WER.
    pub(super) fn refused(who: &Who<'_>, reference: &str, reason: String, audio_secs: f64, names: &[String]) -> Self {
        Self { refused: Some(reason), ..Self::scored(who, reference, "", audio_secs, 0.0, names) }
    }
}

/// `n` as a float (clip counts are small).
pub(super) fn count(n: usize) -> f64 {
    f64::from(u32::try_from(n).unwrap_or(u32::MAX))
}

fn pct(part: usize, whole: usize) -> f64 {
    if whole == 0 { 0.0 } else { 100.0 * count(part) / count(whole) }
}

/// One table row: a model over a tag group.
#[derive(Debug, Clone, Serialize)]
pub(super) struct Row {
    pub(super) model: String,
    pub(super) group: &'static str,
    pub(super) clips: usize,
    pub(super) words: usize,
    pub(super) errors: usize,
    pub(super) wer_pct: f64,
    pub(super) secs_per_clip: f64,
    pub(super) x_realtime: f64,
}

fn in_group(s: &ClipScore, group: &str) -> bool {
    match group {
        "ALL" => true,
        "noisy" => s.noisy,
        lang => s.lang == lang,
    }
}

/// Rows for every model and every non-empty group. Timing leaves refused clips out (they never decoded).
pub(super) fn rows(scores: &[ClipScore], models: &[String]) -> Vec<Row> {
    let mut out = Vec::new();
    for model in models {
        for group in GROUPS {
            let sel: Vec<&ClipScore> = scores.iter().filter(|s| &s.model == model && in_group(s, group)).collect();
            if sel.is_empty() {
                continue;
            }
            let words: usize = sel.iter().map(|s| s.ref_words).sum();
            let errors: usize = sel.iter().map(|s| s.errors).sum();
            let timed: Vec<&ClipScore> = sel.iter().copied().filter(|s| s.refused.is_none()).collect();
            let decode: f64 = timed.iter().map(|s| s.decode_secs).sum();
            let audio: f64 = timed.iter().map(|s| s.audio_secs).sum();
            out.push(Row {
                model: model.clone(),
                group,
                clips: sel.len(),
                words,
                errors,
                wer_pct: 100.0 * super::wer(errors, words),
                secs_per_clip: if timed.is_empty() { 0.0 } else { decode / count(timed.len()) },
                x_realtime: if decode > 0.0 { audio / decode } else { 0.0 },
            });
        }
    }
    out
}

/// A model's product-name accuracy.
#[derive(Debug, Clone, Serialize)]
pub(super) struct NamesBlock {
    pub(super) model: String,
    pub(super) total: usize,
    pub(super) hits: usize,
    pub(super) pct: f64,
    pub(super) per_name: Vec<NameTally>,
}

/// Names pooled over every clip of each model.
pub(super) fn names_blocks(scores: &[ClipScore], models: &[String]) -> Vec<NamesBlock> {
    models
        .iter()
        .map(|model| {
            let mut per_name: Vec<NameTally> = Vec::new();
            for t in scores.iter().filter(|s| &s.model == model).flat_map(|s| &s.names) {
                if let Some(p) = per_name.iter_mut().find(|p| p.name == t.name) {
                    p.total += t.total;
                    p.hits += t.hits;
                } else {
                    per_name.push(t.clone());
                }
            }
            let total: usize = per_name.iter().map(|p| p.total).sum();
            let hits: usize = per_name.iter().map(|p| p.hits).sum();
            NamesBlock { model: model.clone(), total, hits, pct: pct(hits, total), per_name }
        })
        .collect()
}

/// The line above the table.
#[derive(Debug, Clone, Serialize)]
pub(super) struct Header {
    pub(super) version: &'static str,
    pub(super) os: &'static str,
    pub(super) arch: &'static str,
    pub(super) gpu: &'static str,
    pub(super) hotwords: bool,
    pub(super) hotword_count: usize,
    pub(super) path: &'static str,
    /// How a single-pass decode was limited (`engine_limit.rs`): the retry step, the token cap and flash attention.
    pub(super) arm: String,
    /// The page language `--page` forced, when it did.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) page: Option<&'static str>,
    pub(super) folder: String,
    pub(super) clips: usize,
}

/// Load and first-decode time of a model, kept out of the per-clip numbers.
#[derive(Debug, Clone, Serialize)]
pub(super) struct Warmup {
    pub(super) model: String,
    pub(super) load_secs: f64,
    pub(super) first_decode_secs: f64,
}

/// A clip a path refused, under one model.
#[derive(Debug, Clone, Serialize)]
pub(super) struct Refused {
    pub(super) model: String,
    pub(super) clip: String,
    pub(super) reason: String,
}

/// Everything the scorecard says.
#[derive(Debug, Clone, Serialize)]
pub(super) struct Report {
    pub(super) header: Header,
    pub(super) warmups: Vec<Warmup>,
    pub(super) rows: Vec<Row>,
    pub(super) names: Vec<NamesBlock>,
    pub(super) models_skipped: Vec<Skip>,
    pub(super) skipped: Vec<Skip>,
    pub(super) refused: Vec<Refused>,
}

/// The refused clips of every score.
pub(super) fn refused_list(scores: &[ClipScore]) -> Vec<Refused> {
    scores
        .iter()
        .filter_map(|s| s.refused.as_ref().map(|r| Refused { model: s.model.clone(), clip: s.clip.clone(), reason: r.clone() }))
        .collect()
}

/// The report as plain text: header, table, names, then what was skipped or refused.
pub(super) fn render_text(r: &Report) -> String {
    let h = &r.header;
    let hot = if h.hotwords { format!("hotwords on ({})", h.hotword_count) } else { "hotwords off".to_owned() };
    let page = h.page.map_or_else(String::new, |p| format!(" · page forced {p}"));
    let mut lines = vec![
        format!("Kun {} · {} {} · gpu {} · {hot} · path {}{page} · {} · {} · {} clips", h.version, h.os, h.arch, h.gpu, h.path, h.arm, h.folder, h.clips),
        String::new(),
        format!("{:<7} {:<6} {:>5} {:>6} {:>7} {:>7} {:>12}", "model", "group", "clips", "words", "WER %", "s/clip", "x real time"),
    ];
    for row in &r.rows {
        lines.push(format!(
            "{:<7} {:<6} {:>5} {:>6} {:>7.1} {:>7.2} {:>12.1}",
            row.model, row.group, row.clips, row.words, row.wer_pct, row.secs_per_clip, row.x_realtime
        ));
    }
    for w in &r.warmups {
        lines.push(format!("warm-up {}: load {:.2} s, first decode {:.2} s (not in the table)", w.model, w.load_secs, w.first_decode_secs));
    }
    for n in &r.names {
        lines.push(String::new());
        lines.push(format!("names [{}]: {}/{} ({:.0}%)", n.model, n.hits, n.total, n.pct));
        lines.extend(n.per_name.iter().map(|p| format!("  {:<12} {}/{} ({:.0}%)", p.name, p.hits, p.total, pct(p.hits, p.total))));
    }
    let lists = [("models skipped · نماذج متروكة", &r.models_skipped), ("clips skipped · مقاطع متروكة", &r.skipped)];
    for (title, list) in lists.into_iter().filter(|(_, l)| !l.is_empty()) {
        lines.push(String::new());
        lines.push(format!("{title}:"));
        lines.extend(list.iter().map(|s| format!("  {}: {}", s.name, s.reason)));
    }
    if !r.refused.is_empty() {
        lines.push(String::new());
        lines.push("refused, scored as all words deleted · مرفوضة وتُحسب كلها محذوفة:".to_owned());
        lines.extend(r.refused.iter().map(|x| format!("  [{}] {}: {}", x.model, x.clip, x.reason)));
    }
    lines.join("\n")
}

/// The report as one JSON object.
pub(super) fn render_json(r: &Report) -> String {
    serde_json::to_string_pretty(r).unwrap_or_else(|e| format!("{{\"error\":\"{e}\"}}"))
}
