use std::path::{Path, PathBuf};

use super::{Ctl, RunError, capture, exec};
use crate::pool::params::{self, Cmd, MAX_LOOSE_FRAMES, Params, RenderFormat, TextFormat};

// ---- finding the whisper model -------------------------------------------------------------------

/// The ggml files under `dirs` (three levels deep), at least 10 MB and not test stubs.
#[must_use]
pub fn find_models(dirs: &[PathBuf]) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for d in dirs {
        for e in walkdir::WalkDir::new(d).max_depth(3).into_iter().filter_map(Result::ok) {
            let name = e.file_name().to_string_lossy().to_lowercase();
            let bin = Path::new(&name).extension().is_some_and(|x| x == "bin");
            if name.starts_with("ggml-") && bin && !name.contains("test") && e.metadata().is_ok_and(|m| m.is_file() && m.len() > 10_000_000) {
                out.push(e.path().to_path_buf());
            }
        }
    }
    out.sort();
    out
}

/// Where the whisper models usually are (the readiness probe looks in the same places).
#[must_use]
pub fn model_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = dirs::home_dir().map(|h| vec![h.join(".cache/whisper"), h.join("models"), h.join(".local/share/whisper"), h.join(".kun/machine/models")]).unwrap_or_default();
    // Homebrew's whisper-cpp models; a Windows path like `/usr/local/share` would mean `C:\usr\...`.
    if !cfg!(windows) {
        dirs.extend(["/opt/homebrew/share/whisper-cpp", "/usr/local/share/whisper-cpp"].map(PathBuf::from));
    }
    dirs
}

/// The file for the requested model (`base` → `ggml-base.bin`), or the first one when none was named.
#[must_use]
pub fn pick_model(found: &[PathBuf], model: Option<&str>) -> Option<PathBuf> {
    match model {
        Some(m) => {
            let want = format!("ggml-{m}.bin");
            found.iter().find(|p| p.file_name().is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(&want))).cloned()
        }
        None => found.first().cloned(),
    }
}

// ---- the templates -------------------------------------------------------------------------------

/// The programs a run needs.
#[derive(Debug, Clone, Default)]
pub struct ToolPaths {
    pub whisper: Option<PathBuf>,
    pub ffmpeg: Option<PathBuf>,
    pub blender: Option<PathBuf>,
}

fn need(p: Option<&PathBuf>, name: &str) -> Result<PathBuf, RunError> {
    p.cloned().ok_or_else(|| RunError::Failed(format!("{name} is not installed")))
}

fn ffprobe_of(ffmpeg: &Path) -> PathBuf {
    ffmpeg.with_file_name(if cfg!(windows) { "ffprobe.exe" } else { "ffprobe" })
}

/// Runs the job's template over the downloaded `inputs` and returns the output files (in `out`).
///
/// # Errors
/// [`RunError`]: a cancel, a failed tool, or no output.
pub async fn run_template(p: &Params, inputs: &[PathBuf], work: &Path, out: &Path, tools: &ToolPaths, ctl: &Ctl) -> Result<Vec<PathBuf>, RunError> {
    let io = |e: std::io::Error| RunError::Failed(e.to_string());
    std::fs::create_dir_all(out).map_err(io)?;
    let n = inputs.len().max(1);
    let mut outputs = Vec::new();
    match p {
        Params::Transcribe { model, language, format } => {
            let (whisper, ffmpeg) = (need(tools.whisper.as_ref(), "whisper-cli")?, need(tools.ffmpeg.as_ref(), "ffmpeg")?);
            let found = find_models(&model_dirs());
            let model_path = pick_model(&found, model.as_deref()).ok_or_else(|| RunError::Failed("the whisper model is not installed".into()))?;
            for (i, input) in inputs.iter().enumerate() {
                let base = i as f64 / n as f64;
                let wav = work.join(format!("{i}.wav"));
                exec(&params::wav_cmd(&ffmpeg, input, &wav), ctl, |l| ctl.note(l)).await?;
                let name = input.file_name().map(|f| params::stem(&f.to_string_lossy())).unwrap_or_default();
                let prefix = out.join(&name);
                let step = 1.0 / n as f64;
                exec(&params::whisper_cmd(&whisper, &model_path, &wav, &prefix, *format, language.as_deref()), ctl, |l| {
                    ctl.note(l);
                    if let Some(pr) = params::whisper_progress(l) {
                        ctl.set_progress(base + pr * step);
                    }
                })
                .await?;
                outputs.push(out.join(format!("{name}.{}", if *format == TextFormat::Srt { "srt" } else { "txt" })));
                ctl.set_progress((i + 1) as f64 / n as f64);
            }
        }
        Params::Encode { preset } => {
            let ffmpeg = need(tools.ffmpeg.as_ref(), "ffmpeg")?;
            let probe = ffprobe_of(&ffmpeg);
            for (i, input) in inputs.iter().enumerate() {
                let base = i as f64 / n as f64;
                let step = 1.0 / n as f64;
                let duration = capture(&Cmd { program: probe.to_string_lossy().into_owned(), args: ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1"].iter().map(|s| (*s).to_owned()).chain([input.to_string_lossy().into_owned()]).collect() }, ctl).await.and_then(|o| params::parse_duration(&o));
                let name = input.file_name().map(|f| params::stem(&f.to_string_lossy())).unwrap_or_default();
                let dest = out.join(format!("{name}-{}.mp4", preset.id()));
                exec(&params::encode_cmd(&ffmpeg, *preset, cfg!(target_os = "macos"), input, &dest), ctl, |l| {
                    if let (Some(t), Some(d)) = (params::ffmpeg_out_time(l), duration) {
                        ctl.set_progress(base + (t / d).min(1.0) * step);
                    } else if !l.starts_with(['o', 'f', 'b', 't', 'd', 'p', 's']) || l.contains("rror") {
                        ctl.note(l);
                    }
                })
                .await?;
                outputs.push(dest);
                ctl.set_progress((i + 1) as f64 / n as f64);
            }
        }
        Params::Render { engine, start, end, format } => {
            let blender = need(tools.blender.as_ref(), "blender")?;
            let file = inputs.iter().find(|f| f.extension().is_some_and(|e| e.eq_ignore_ascii_case("blend"))).or(inputs.first()).ok_or_else(|| RunError::Failed("no .blend file".into()))?;
            let version = capture(&Cmd { program: blender.to_string_lossy().into_owned(), args: vec!["--version".into()] }, ctl).await.and_then(|o| params::parse_blender_version(&o)).unwrap_or((4, 2));
            let engine_id = params::engine_id(*engine, version);
            let frames = work.join("frames");
            std::fs::create_dir_all(&frames).map_err(io)?;
            let total = f64::from(end - start + 1);
            exec(&params::blender_render_cmd(&blender, engine_id, file, &frames, *start, *end), ctl, |l| {
                ctl.note(l);
                if let Some(f) = params::blender_frame(l) {
                    ctl.set_progress((f64::from(f.saturating_sub(*start)) + 1.0) / total * 0.95);
                }
            })
            .await?;
            let mut pngs: Vec<PathBuf> = std::fs::read_dir(&frames).map_err(io)?.filter_map(Result::ok).map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "png")).collect();
            pngs.sort();
            if pngs.is_empty() {
                return Err(RunError::Failed("blender wrote no frames".into()));
            }
            let stem = params::stem(&file.file_name().map(|f| f.to_string_lossy().into_owned()).unwrap_or_default());
            if *format == RenderFormat::Mp4 {
                let ffmpeg = need(tools.ffmpeg.as_ref(), "ffmpeg")?;
                let fps = capture(&params::blender_fps_cmd(&blender, file), ctl).await.and_then(|o| params::parse_kun_fps(&o)).unwrap_or(24);
                let dest = out.join(format!("{stem}.mp4"));
                exec(&params::frames_to_mp4_cmd(&ffmpeg, &frames, *start, fps, &dest), ctl, |l| ctl.note(l)).await?;
                outputs.push(dest);
            } else if pngs.len() <= MAX_LOOSE_FRAMES {
                outputs = pngs;
            } else {
                let archive = out.join("frames.tar.gz");
                exec(&params::tar_cmd(&archive, &frames), ctl, |l| ctl.note(l)).await?;
                outputs.push(archive);
            }
        }
    }
    if outputs.iter().any(|o| !o.is_file()) {
        return Err(RunError::Failed("the tool finished without writing its output".into()));
    }
    ctl.set_progress(1.0);
    Ok(outputs)
}
