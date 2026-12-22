//! `Kun --voice-eval`: parses the flags, runs every clip through the real dictation path for each model on disk, and
//! prints the scorecard. Nothing downloads, and the engine is always the local whisper. Exit codes: 0 scored, 1 nothing
//! to score, 2 bad usage.

use std::{
    io::Write as _,
    path::{Path, PathBuf},
    time::Instant,
};

use tokio::runtime::Runtime;

use super::{
    clips::{self, Found, Skip},
    ear, lang,
    report::{self, ClipScore, Header, Report, Warmup, Who},
    one,
    stream::Stream,
};
use crate::voice::{
    audio, converse, engine,
    engine::SttEngine as _,
    hotwords,
    model::{self, Model},
    queries::{kun_home, scope_from},
};

const USAGE: &str = "الاستخدام · usage: Kun --voice-eval [DIR] [--models base,small,turbo] [--stream [--one-session] [--paced]] [--page ar|en] [--dept ID] [--no-hotwords] [--cpu] [--json] [--out FILE]\n       Kun --voice-eval --lang-probe [DIR] [--models base] [--cut SECONDS] [--json] [--out FILE]\n       Kun --voice-eval --ear [DIR] [--out FILE]\n       Kun --voice-eval --latency [--days N | --hours N] [--json] [--out FILE]";
const NOT_BUILT: &str = "هذا الإصدار بلا الصوت، ابنِه بميزة `voice` · this build has no voice; build with the `voice` feature";

/// What the command line asked for.
#[allow(clippy::struct_excessive_bools)] // one bool per flag
pub(super) struct Opts {
    pub(super) dir: Option<String>,
    pub(super) models: Vec<Model>,
    pub(super) stream: bool,
    pub(super) dept: Option<String>,
    pub(super) hotwords: bool,
    pub(super) json: bool,
    pub(super) out: Option<PathBuf>,
    pub(super) latency: bool,
    pub(super) days: u32,
    /// The last N hours; wins over `days` when both are given.
    pub(super) hours: Option<u32>,
    pub(super) lang_probe: bool,
    pub(super) cut: Option<f64>,
    /// The page language every clip is scored as, in place of the one in its name.
    pub(super) page: Option<&'static str>,
    /// Keep the model off the GPU (a Windows laptop has none here).
    pub(super) cpu: bool,
    pub(super) one_session: bool,
    /// `--paced`: with `--stream`, feed at the speed of speech and report lag and decode times (`eval_paced.rs`).
    pub(super) paced: bool,
    /// `--ear`: replay the live recordings through the speech gate (`eval_ear.rs`).
    pub(super) ear: bool,
}

fn parse_models(list: &str) -> Result<Vec<Model>, String> {
    let mut models = Vec::new();
    for id in list.split(',').map(str::trim).filter(|s| !s.is_empty()) {
        let m = Model::parse(Some(id)).map_err(|e| format!("نموذج غير صالح · bad model: {e}"))?;
        if !models.contains(&m) {
            models.push(m);
        }
    }
    if models.is_empty() { Err("لا نماذج · no models named".to_owned()) } else { Ok(models) }
}

/// The flags after `--voice-eval`.
pub(super) fn parse_opts(args: &[String]) -> Result<Opts, String> {
    let mut o = Opts { dir: None, models: Model::ALL.to_vec(), stream: false, dept: None, hotwords: true, json: false, out: None, latency: false, days: 7, hours: None, lang_probe: false, cut: None, page: None, cpu: false, one_session: false, paced: false, ear: false };
    let mut it = args.iter();
    while let Some(a) = it.next() {
        let mut value = |flag: &str| it.next().cloned().ok_or(format!("ينقص قيمة · {flag} needs a value"));
        match a.as_str() {
            "--stream" => o.stream = true,
            "--no-hotwords" => o.hotwords = false,
            "--json" => o.json = true,
            "--latency" => o.latency = true,
            "--cpu" => o.cpu = true,
            "--one-session" => o.one_session = true,
            "--paced" => o.paced = true,
            "--ear" => o.ear = true,
            "--lang-probe" => o.lang_probe = true,
            "--cut" => o.cut = Some(lang::parse_cut(&value("--cut")?)?),
            "--page" => o.page = Some(lang::parse_page(&value("--page")?)?),
            "--models" => o.models = parse_models(&value("--models")?)?,
            "--dept" => o.dept = Some(value("--dept")?),
            "--out" => o.out = Some(PathBuf::from(value("--out")?)),
            "--hours" => o.hours = Some(value("--hours")?.parse().map_err(|_| "--hours يحتاج عددًا صحيحًا · --hours needs a whole number".to_owned())?),
            "--days" => o.days = value("--days")?.parse().map_err(|_| "--days يحتاج عددًا صحيحًا · --days needs a whole number".to_owned())?,
            flag if flag.starts_with("--") => return Err(format!("خيار غير معروف · unknown option {flag}")),
            dir if o.dir.is_none() => o.dir = Some(dir.to_owned()),
            _ => return Err("مجلد واحد فقط · one folder only".to_owned()),
        }
    }
    lang::check(&o)?;
    Ok(o)
}

/// The latency window in seconds: `--hours` when given, else `--days`.
pub(super) fn window_secs(o: &Opts) -> u64 {
    o.hours.map_or_else(|| u64::from(o.days) * 86_400, |h| u64::from(h) * 3_600)
}

/// The engine the scorecard uses. Always the local whisper, whatever `voice.engine` or `KUN_VOICE_ENGINE` says:
/// the baseline must not depend on a remote worker.
#[must_use]
pub(super) fn local_engine(_configured: engine::VoiceConfig, path: PathBuf) -> engine::WhisperLocal {
    engine::WhisperLocal { path, partial: false }
}

/// Prints `text` and, with `--out`, writes it to the file too (a Windows release build has no console).
pub(super) fn emit(text: &str, out: Option<&Path>) {
    let _ = writeln!(std::io::stdout(), "{text}");
    if let Some(path) = out
        && let Err(e) = std::fs::write(path, format!("{text}\n"))
    {
        eprintln!("--out {}: {e}", path.display());
    }
}

/// Runs `Kun --voice-eval …` when `args` (without the program name) starts with it. `Some(code)` is the exit code.
#[must_use]
pub(super) fn main(args: &[String]) -> Option<i32> {
    let (first, rest) = args.split_first()?;
    if first != "--voice-eval" {
        return None;
    }
    let Ok(o) = super::arm::strip(rest).and_then(|(rest, arm)| { arm.apply(); parse_opts(&rest) }).inspect_err(|why| eprintln!("{why}\n{USAGE}")) else { return Some(2) };
    if o.cpu {
        engine::set_gpu(false);
    }
    // The latency arm: the turn log's own report, no clips and no model involved.
    if o.latency {
        emit(&super::super::turnlog::latency_main(window_secs(&o), o.json), o.out.as_deref());
        return Some(0);
    }
    if !cfg!(feature = "voice") {
        emit(NOT_BUILT, o.out.as_deref());
        return Some(1);
    }
    ear::show_errors_only();
    if o.lang_probe || o.one_session || o.ear {
        return Some(if o.ear { ear::main(&o) } else if o.lang_probe { lang::main(&o) } else { one::main(&o) });
    }
    let result = scorecard(&o);
    engine::evict_all();
    Some(match result {
        Ok(report) => {
            emit(&super::paced::attach(if o.json { report::render_json(&report) } else { report::render_text(&report) }, o.json), o.out.as_deref());
            0
        }
        Err(message) => {
            emit(&message, o.out.as_deref());
            1
        }
    })
}

pub(super) fn hotword_list(o: &Opts) -> Vec<String> {
    if !o.hotwords {
        return Vec::new();
    }
    let vocab = kun_home().map(|d| hotwords::load_vocab(&d)).unwrap_or_default();
    hotwords::hotword_list_in(&vocab, &scope_from(o.dept.as_deref(), None, None, None).as_scope())
}

pub(super) fn ready_models(want: &[Model]) -> (Vec<(Model, PathBuf)>, Vec<Skip>) {
    let (mut ready, mut skipped) = (Vec::new(), Vec::new());
    for &m in want {
        let path = model::model_path(m);
        if model::is_ready(&path, m) {
            ready.push((m, path));
        } else {
            skipped.push(Skip { name: m.id().to_owned(), reason: "غير محمّل، لا شيء يُنزَّل هنا · not on disk, nothing downloads here".to_owned() });
        }
    }
    (ready, skipped)
}

/// What every model's run shares.
struct Ctx<'a> {
    clips: &'a [Found],
    names: &'a [String],
    words: &'a [String],
    rt: &'a Runtime,
}

/// Decodes one clip: its samples and rate in, `(text, decode seconds)` or the reason it was refused out.
type Decode<'a> = dyn FnMut(&Found, &[f32], u32) -> Result<(String, f64), String> + 'a;

fn score_all(model: &str, ctx: &Ctx<'_>, decode: &mut Decode<'_>) -> Vec<ClipScore> {
    ctx.clips
        .iter()
        .map(|c| {
            let who = Who { clip: &c.name, model, tags: c.tags };
            let (samples, rate) = match clips::read_wav(&c.wav) {
                Ok(v) => v,
                Err(e) => return ClipScore::refused(&who, &c.reference, e.to_string(), 0.0, ctx.names),
            };
            let audio_secs = report::count(samples.len()) / f64::from(rate);
            match decode(c, &samples, rate).inspect(|(text, _)| super::arm::note(&c.name, model, &c.reference, text)) {
                Ok((text, secs)) => ClipScore::scored(&who, &c.reference, &text, audio_secs, secs, ctx.names),
                Err(why) => ClipScore::refused(&who, &c.reference, why, audio_secs, ctx.names),
            }
        })
        .collect()
}

/// The page's path: `audio::prepare`, then `WhisperLocal` through the `SttEngine` trait, as `transcribe` does.
fn decode_clip(local: &engine::WhisperLocal, ctx: &Ctx<'_>, hint: &str, samples: &[f32], rate: u32) -> Result<(String, f64), String> {
    let started = Instant::now();
    let pcm = audio::prepare(&samples.iter().flat_map(|s| s.to_le_bytes()).collect::<Vec<u8>>(), rate).map_err(|e| e.to_string())?;
    let out = ctx.rt.block_on(local.transcribe(&pcm, Some(hint), ctx.words)).map_err(|e| e.to_string())?;
    // As the `transcribe` command does after its decode: the names the lexicon knows put right (`--name-fix off` skips it).
    let text = if crate::voice::namefix::enabled() { crate::voice::namefix::fix_with(&out.text, &crate::voice::lexicon_load::current()) } else { out.text };
    Ok((text, started.elapsed().as_secs_f64()))
}

/// Loads the model cold and runs one silent decode, so neither lands in the clips' numbers.
pub(super) fn warm_up(model: &str, path: &Path) -> Result<Warmup, String> {
    engine::evict_all();
    let started = Instant::now();
    engine::warm(path).map_err(|e| e.to_string())?;
    let load_secs = started.elapsed().as_secs_f64();
    let started = Instant::now();
    engine::run_blocking(path, &audio::pad_for_whisper(vec![0.0; 16_000]), Some("en"), "", true).map_err(|e| e.to_string())?;
    Ok(Warmup { model: model.to_owned(), load_secs, first_decode_secs: started.elapsed().as_secs_f64() })
}

fn run_model(o: &Opts, model: Model, path: PathBuf, ctx: &Ctx<'_>) -> Result<(Vec<ClipScore>, Warmup), String> {
    let id = model.id();
    let warm = warm_up(id, &path)?;
    let scores = if o.stream {
        let mut stream = Stream::new(path, ctx.words, o.paced);
        score_all(id, ctx, &mut |c, samples, rate| stream.decode(lang::page_hint(o.page, c.tags.lang), samples, rate))
    } else {
        let local = local_engine(engine::load_config(), path);
        score_all(id, ctx, &mut |c, samples, rate| decode_clip(&local, ctx, lang::page_hint(o.page, c.tags.lang), samples, rate))
    };
    Ok((scores, warm))
}

pub(super) fn nothing(why: &str, skipped: &[Skip]) -> String {
    let lines = skipped.iter().map(|s| format!("  {}: {}", s.name, s.reason));
    std::iter::once(why.to_owned()).chain(lines).collect::<Vec<_>>().join("\n")
}

/// The whole run: discover, load what is on disk, score every clip under every model.
fn scorecard(o: &Opts) -> Result<Report, String> {
    let dir = o.dir.as_deref().map(str::trim).filter(|d| !d.is_empty()).map(PathBuf::from).or_else(clips::default_dir).ok_or("لا مجلد منزل · no home folder to look in")?;
    let found = clips::discover(&dir).map_err(|e| format!("تعذّرت قراءة {} · cannot read {}: {e}", dir.display(), dir.display()))?;
    if found.clips.is_empty() {
        return Err(nothing(&format!("لا مقاطع للتقييم في {0} · no clips to score in {0}", dir.display()), &found.skipped));
    }
    let (ready, models_skipped) = ready_models(&o.models);
    if ready.is_empty() {
        return Err(nothing("لا نموذج على القرص · no speech model on disk", &models_skipped));
    }
    let rt = tokio::runtime::Builder::new_multi_thread().enable_all().build().map_err(|e| e.to_string())?;
    let (names, words) = (clips::load_names(&dir), hotword_list(o));
    let ctx = Ctx { clips: &found.clips, names: &names, words: &words, rt: &rt };
    let (mut scores, mut warmups, mut ids, mut models_skipped) = (Vec::new(), Vec::new(), Vec::new(), models_skipped);
    for (model, path) in ready {
        match run_model(o, model, path, &ctx) {
            Ok((mut s, w)) => {
                ids.push(model.id().to_owned());
                scores.append(&mut s);
                warmups.push(w);
            }
            Err(reason) => models_skipped.push(Skip { name: model.id().to_owned(), reason }),
        }
    }
    if ids.is_empty() {
        return Err(nothing("لا نموذج اشتغل · no model could run", &models_skipped));
    }
    Ok(Report {
        header: Header {
            version: env!("CARGO_PKG_VERSION"),
            os: std::env::consts::OS,
            arch: std::env::consts::ARCH,
            gpu: lang::gpu_label(o.cpu),
            hotwords: o.hotwords,
            hotword_count: words.len(),
            arm: engine::limit_label(),
            path: if !o.stream { "clip" } else if converse::gate_loads() { "stream, ear on" } else { "stream, ear off (no speech model)" },
            page: o.page,
            folder: dir.display().to_string(),
            clips: found.clips.len(),
        },
        warmups,
        rows: report::rows(&scores, &ids),
        names: report::names_blocks(&scores, &ids),
        models_skipped,
        skipped: found.skipped,
        refused: report::refused_list(&scores),
    })
}
