//! `Kun --voice-eval --meeting DIR [--models base,small] [--minutes haiku,sonnet] [--runs 1] [--show] [--out FILE]`: a scripted
//! meeting played through the real transcript, and the minutes scored against what the script says was agreed.
//!
//! A script is `NAME.meet`, one line of speech a row: `mm:ss | speaker | words | mark`. The mark is empty, `d` (this line
//! settles a decision), `t` (this line gives a task) or `=` (this line accepts the marked one before it). `NAME-01.wav`, `NAME-02.wav`, ... beside it are its rows read aloud
//! (16 kHz mono).
//!
//! `--models` plays every speaker at once, at the speed of speech, on a track of their own, and prints the words wrong, the
//! rows nothing was written for, the rows written for somebody else and how long after a row its words came. `--minutes`
//! gives the script's own words to the model, or with `--models` the words that were heard: an item is right when it cites a marked row, missed when no item cites the
//! row, and invented when it cites a row without that mark.

use std::{
    collections::BTreeSet,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant},
};

use super::{
    actions, summary,
    transcript::Transcript,
    transcript_md::clock,
    transcript_types::{Line, TranscriptEvent},
};
use crate::voice::{
    eval::{read_wav, word_errors},
    model::{self, Model},
};

const USAGE: &str = "usage: Kun --voice-eval --meeting DIR [--models base,small] [--minutes haiku,sonnet] [--runs N] [--show] [--out FILE]";
const RATE: usize = 16_000;
/// 100 ms, as the page sends it.
const CHUNK: usize = RATE / 10;
/// How far from its row's start a written line may begin and still be that row's.
const NEAR_MS: u32 = 2_500;

#[derive(Debug, Clone, PartialEq, Eq)]
struct Row {
    at_ms: u32,
    who: String,
    words: String,
    mark: Option<char>,
}

/// The rows of a script.
///
/// # Errors
/// The first row that cannot be read.
fn parse(raw: &str) -> Result<Vec<Row>, String> {
    raw.lines()
        .filter(|l| !l.trim().is_empty() && !l.starts_with('#'))
        .map(|l| {
            let f: Vec<&str> = l.split('|').map(str::trim).collect();
            let (m, s) = f[0].split_once(':').ok_or(format!("no time: {l}"))?;
            let n = |x: &str| x.parse::<u32>().map_err(|_| format!("bad time: {l}"));
            let [_, who, words, ..] = f[..] else { return Err(format!("needs time | speaker | words: {l}")) };
            let mark = f.get(3).and_then(|x| x.chars().next()).filter(|c| matches!(c, 'd' | 't' | '='));
            Ok(Row { at_ms: (n(m)? * 60 + n(s)?) * 1000, who: who.to_owned(), words: words.to_owned(), mark })
        })
        .collect()
}

/// A written line and when it reached the page, both in ms from the start.
type Written = (Line, u32);

fn play(rows: &[Row], sounds: &[Vec<f32>], path: PathBuf, lang: &str) -> Vec<Written> {
    let (hot, lex) = actions::hot_prompt();
    let start = Instant::now();
    let got: Arc<Mutex<Vec<Written>>> = Arc::default();
    let store = Arc::clone(&got);
    let emit = Arc::new(move |e| {
        if let TranscriptEvent::Line { line } = e {
            let at = u32::try_from(start.elapsed().as_millis()).unwrap_or(u32::MAX);
            store.lock().unwrap_or_else(PoisonError::into_inner).push((line, at));
        }
    });
    let t = Transcript::new(actions::setup(path, hot, lex, lang, emit), start);
    let people: BTreeSet<&str> = rows.iter().map(|r| r.who.as_str()).collect();
    let at = |r: &Row| r.at_ms as usize * RATE / 1000;
    let end = rows.iter().zip(sounds).map(|(r, s)| at(r) + s.len()).max().unwrap_or(0) + RATE;
    for from in (0..end).step_by(CHUNK) {
        for who in &people {
            // A quiet room, not digital silence: the detector learns its floor from it.
            let mut pcm: Vec<f32> = (0..CHUNK).map(|i| if (from + i) % 3 == 0 { 0.0006 } else { -0.0003 }).collect();
            for (r, s) in rows.iter().zip(sounds).filter(|(r, _)| r.who == *who) {
                for (i, p) in pcm.iter_mut().enumerate() {
                    if let Some(x) = (from + i).checked_sub(at(r)).and_then(|k| s.get(k)) {
                        *p += x;
                    }
                }
            }
            let _ = t.feed(who, who, pcm);
        }
        let due = Duration::from_millis((from + CHUNK) as u64 * 1000 / RATE as u64);
        std::thread::sleep(due.saturating_sub(start.elapsed()));
    }
    drop(t.stop());
    std::mem::take(&mut *got.lock().unwrap_or_else(PoisonError::into_inner))
}

fn pct(part: usize, whole: usize) -> f64 {
    #[allow(clippy::cast_precision_loss)] // counts of words
    let share = part as f64 * 100.0 / whole.max(1) as f64;
    share
}

fn score_play(rows: &[Row], sounds: &[Vec<f32>], got: &[Written]) -> String {
    let (mut wrong, mut words) = (0, 0);
    for who in rows.iter().map(|r| &r.who).collect::<BTreeSet<_>>() {
        let said: Vec<&str> = rows.iter().filter(|r| r.who == *who).map(|r| r.words.as_str()).collect();
        let mut mine: Vec<&Line> = got.iter().map(|g| &g.0).filter(|l| l.track == *who).collect();
        mine.sort_by_key(|l| l.at_ms);
        let wrote: Vec<&str> = mine.iter().map(|l| l.text.as_str()).collect();
        let (e, n) = word_errors(&said.join(" "), &wrote.join(" "));
        (wrong, words) = (wrong + e, words + n);
    }
    let (mut lost, mut waits) = (0, Vec::new());
    for (r, s) in rows.iter().zip(sounds) {
        let ends = r.at_ms + u32::try_from(s.len() * 1000 / RATE).unwrap_or(0);
        match got.iter().filter(|(l, _)| l.track == r.who && l.at_ms.abs_diff(r.at_ms) <= NEAR_MS).map(|(_, at)| at.saturating_sub(ends)).max() {
            Some(w) => waits.push(w),
            None => lost += 1,
        }
    }
    waits.sort_unstable();
    let pick = |p: usize| waits.get((waits.len() * p).div_ceil(100).saturating_sub(1)).copied().unwrap_or(0);
    format!("{:.1}% words wrong ({wrong} of {words}) · {lost} of {} rows lost · words after a row: p50 {} ms, p90 {} ms, max {} ms", pct(wrong, words), rows.len(), pick(50), pick(90), pick(100))
}

/// Right, missed and invented, for one mark. A row marked `=` settles the same thing as the marked row before it.
fn tally(rows: &[Row], items: &[summary::Item], mark: char) -> (usize, usize, usize) {
    let mut want: Vec<(char, Vec<String>)> = Vec::new();
    for r in rows {
        match (r.mark, want.last_mut()) {
            (Some('='), Some((_, times))) => times.push(clock(r.at_ms)),
            (Some(m), _) => want.push((m, vec![clock(r.at_ms)])),
            _ => {}
        }
    }
    want.retain(|(m, _)| *m == mark);
    let right = want.iter().filter(|(_, times)| items.iter().any(|i| times.contains(&i.at))).count();
    let invented = items.iter().filter(|i| !want.iter().any(|(_, times)| times.contains(&i.at))).count();
    (right, want.len() - right, invented)
}

fn lines_of(rows: &[Row]) -> Vec<Line> {
    rows.iter()
        .map(|r| Line { name: r.who.clone(), track: r.who.clone(), text: r.words.clone(), lang: String::new(), at_ms: r.at_ms })
        .collect()
}

struct Opts {
    dir: PathBuf,
    models: Vec<Model>,
    minutes: Vec<String>,
    runs: usize,
    /// Print the minutes themselves.
    show: bool,
    out: Option<PathBuf>,
}

fn parse_opts(args: &[String]) -> Result<Opts, String> {
    let mut o = Opts { dir: PathBuf::new(), models: vec![], minutes: vec![], runs: 1, show: false, out: None };
    let mut it = args.iter();
    while let Some(a) = it.next() {
        let mut value = || it.next().cloned().ok_or(format!("{a} needs a value"));
        match a.as_str() {
            "--meeting" => o.dir = PathBuf::from(value()?),
            "--models" => o.models = value()?.split(',').map(|m| Model::parse(Some(m)).map_err(|e| e.to_string())).collect::<Result<_, _>>()?,
            "--minutes" => o.minutes = value()?.split(',').map(str::to_owned).collect(),
            "--runs" => o.runs = value()?.parse().ok().filter(|n| (1..=10).contains(n)).ok_or("--runs takes 1 to 10")?,
            "--show" => o.show = true,
            "--out" => o.out = Some(PathBuf::from(value()?)),
            other => return Err(format!("unknown option {other}")),
        }
    }
    if o.minutes.iter().any(|m| !matches!(m.as_str(), "haiku" | "sonnet")) || (o.models.is_empty() && o.minutes.is_empty()) {
        return Err("name --models, --minutes (haiku, sonnet) or both".to_owned());
    }
    Ok(o)
}

type Script = (String, Vec<Row>);

fn scripts(dir: &Path) -> Result<Vec<Script>, String> {
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir).map_err(|e| e.to_string())?.filter_map(|f| Some(f.ok()?.path())).filter(|p| p.extension().is_some_and(|x| x == "meet")).collect();
    files.sort();
    files
        .iter()
        .map(|p| Ok((p.file_stem().unwrap_or_default().to_string_lossy().into_owned(), parse(&std::fs::read_to_string(p).map_err(|e| e.to_string())?)?)))
        .collect()
}

/// The script as the transcript wrote it: each row's words are the lines that began near it on its speaker's track.
fn as_heard(rows: &[Row], got: &[Written]) -> Vec<Row> {
    let words = |r: &Row| {
        let near = got.iter().map(|g| &g.0).filter(|l| l.track == r.who && l.at_ms.abs_diff(r.at_ms) <= NEAR_MS);
        near.map(|l| l.text.as_str()).collect::<Vec<_>>().join(" ")
    };
    rows.iter().map(|r| Row { words: words(r), ..r.clone() }).collect()
}

/// The scores of a played script, and the script as each model heard it.
fn replayed(o: &Opts, (name, rows): &Script, heard: &mut Vec<Script>) -> Vec<String> {
    let sounds: Result<Vec<Vec<f32>>, String> = (1..=rows.len()).map(|i| read_wav(&o.dir.join(format!("{name}-{i:02}.wav"))).map(|(s, _)| s).map_err(|e| e.to_string())).collect();
    let Ok(sounds) = sounds else { return vec![format!("{name}: no sound beside the script, not played")] };
    let lang = if rows.iter().any(|r| r.words.chars().any(|c| ('ا'..='ي').contains(&c))) { "ar" } else { "en" };
    o.models
        .iter()
        .map(|m| {
            let path = model::model_path(*m);
            if !model::is_ready(&path, *m) || crate::voice::engine::warm(&path).is_err() {
                return format!("{name} [{}]: not on this computer", m.id());
            }
            let got = play(rows, &sounds, path, lang);
            heard.push((format!("{name} as {} heard it", m.id()), as_heard(rows, &got)));
            format!("{name} [{}]: {}", m.id(), score_play(rows, &sounds, &got))
        })
        .collect()
}

async fn minuted(o: &Opts, all: &[Script]) -> Vec<String> {
    let mut out = Vec::new();
    for model in &o.minutes {
        let asked: Vec<_> = all.iter().flat_map(|s| std::iter::repeat_n(s, o.runs)).map(|(_, rows)| async move { (rows, Instant::now(), summary::ask(model, &lines_of(rows)).await, Instant::now()) }).collect();
        let (mut sums, mut none, mut secs) = ([(0, 0, 0); 2], 0, Vec::new());
        for (rows, from, got, to) in futures_util::future::join_all(asked).await {
            secs.push(to.duration_since(from).as_secs());
            let Some(minutes) = got else {
                none += 1;
                continue;
            };
            if o.show {
                out.push(format!("{}\n{}", rows[0].words, summary::markdown(&minutes, "en")));
            }
            for (sum, (items, mark)) in sums.iter_mut().zip([(&minutes.decisions, 'd'), (&minutes.tasks, 't')]) {
                let (r, l, i) = tally(rows, items, mark);
                *sum = (sum.0 + r, sum.1 + l, sum.2 + i);
            }
        }
        secs.sort_unstable();
        let [d, t] = sums;
        out.push(format!("minutes by {model}: decisions right {}, missed {}, invented {} · tasks right {}, missed {}, invented {} · no minutes {none} · {} to {} s", d.0, d.1, d.2, t.0, t.1, t.2, secs.first().unwrap_or(&0), secs.last().unwrap_or(&0)));
    }
    out
}

/// Runs the arm; the exit code.
#[must_use]
pub fn main(args: &[String]) -> i32 {
    let ready = parse_opts(args).and_then(|o| scripts(&o.dir).map(|s| (o, s)));
    let (o, all) = match ready {
        Ok(r) => r,
        Err(why) => {
            eprintln!("{why}\n{USAGE}");
            return 2;
        }
    };
    let mut heard = Vec::new();
    let mut out: Vec<String> = Vec::new();
    if !o.models.is_empty() {
        out.extend(all.iter().flat_map(|s| replayed(&o, s, &mut heard)).collect::<Vec<_>>());
    }
    // With a played meeting the minutes come from what was heard, mistakes and all.
    let source = if heard.is_empty() { &all } else { &heard };
    if let Ok(rt) = tokio::runtime::Builder::new_multi_thread().enable_all().build() {
        out.extend(rt.block_on(minuted(&o, source)));
    }
    // A loaded model must go before the process does: Metal aborts otherwise.
    crate::voice::engine::evict_all();
    let text = out.join("\n");
    println!("{text}");
    if let Some(p) = &o.out {
        let _ = std::fs::write(p, text);
    }
    0
}

#[cfg(test)]
#[path = "replay_test.rs"]
mod tests;
