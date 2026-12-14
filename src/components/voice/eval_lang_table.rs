//! The language probe's table and its JSON. Numbers and language codes only.

use super::{Probe, Stats};

fn pct(w: Option<f64>) -> String {
    w.map_or_else(|| "-".to_owned(), |p| format!("{p:.1}"))
}

fn stat_text(s: Stats) -> String {
    format!("{:.3} / {:.3} / {:.3}", s.min, s.median, s.max)
}

pub(super) fn render_text(p: &Probe) -> String {
    let cut = p.cut_secs.map_or_else(String::new, |s| format!(" · first {s} s of each clip"));
    let hot = if p.hotwords { format!("hotwords on ({})", p.hotword_count) } else { "hotwords off".to_owned() };
    let mut lines = vec![format!("Kun {} · language probe · gpu {} · {hot}{cut} · {}", p.version, p.gpu, p.folder)];
    for m in &p.models {
        lines.push(String::new());
        lines.push(format!("model {}", m.model));
        lines.push(format!(
            "{:<15} {:>5}   {:>15}{:>6}{:>8}   {:>15}{:>6}{:>8}   {:>12}{:>6}{:>6}{:>8}   {:>18}{:>7}{:>7}{:>6}",
            "clip", "secs", "forced en: conf", "ms", "wrong%", "forced ar: conf", "ms", "wrong%", "detect: lang", "conf", "ms", "wrong%",
            "detect-only: p(ar)", "p(en)", "share", "ms"
        ));
        for r in &m.rows {
            lines.push(format!(
                "{:<15} {:>5.1}   {:>15.3}{:>6}{:>8}   {:>15.3}{:>6}{:>8}   {:>12}{:>6.3}{:>6}{:>8}   {:>18.3}{:>7.3}{:>7}{:>6}",
                r.clip, r.secs, r.en.conf, r.en.ms, pct(r.en.wrong_pct), r.ar.conf, r.ar.ms, pct(r.ar.wrong_pct),
                r.detect.lang, r.detect.conf, r.detect.ms, pct(r.detect.wrong_pct),
                r.spot.ar, r.spot.en, r.spot.share.map_or_else(|| "-".to_owned(), |v| format!("{v:.3}")), r.spot.ms
            ));
        }
        lines.push(String::new());
        lines.push("confidence, min / median / max, of the forced decode in the clip's own language against the other one:".to_owned());
        for g in &m.groups {
            lines.push(format!(
                "  {:<6} {} clips · own {} · other {} · detect named the own language {} of {}",
                g.lang, g.clips, stat_text(g.matching), stat_text(g.other), g.detect_right, g.clips
            ));
            lines.push(format!(
                "         own share of ar+en, min / median / max {} · at least 0.60: {}, 0.75: {}, 0.90: {} of {} · heard neither {} · median ms: detect-only {} against forced decode {}",
                stat_text(g.share), g.at60, g.at75, g.at90, g.clips, g.unheard, g.detect_ms, g.forced_ms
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

