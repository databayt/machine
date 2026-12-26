use std::{
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};

use tokio::{io::AsyncWriteExt as _, process::Command};

use super::{bus_hands::Runner, bus_parse::cap, config::PICTURE_MAX};

/// A picture to make.
#[derive(Debug, Clone)]
pub struct ImageJob {
    pub seat: String,
    pub ratio: Option<String>,
    pub prompt: String,
    pub out: PathBuf,
}

/// How a picture run ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImageOutcome {
    pub file: Option<PathBuf>,
    pub error: Option<String>,
}

impl ImageOutcome {
    pub(super) fn failed(error: impl Into<String>) -> Self {
        Self { file: None, error: Some(error.into()) }
    }
}

/// kun's picture script.
pub(super) fn image_script() -> Option<PathBuf> {
    crate::pack::kun_dir().ok().map(|k| k.join("scripts").join("bus").join("image.mjs"))
}

/// What a finished script left.
#[derive(Debug)]
pub struct ScriptOut {
    pub code: Option<i32>,
    pub stdout: String,
}

/// Kills a process group on drop (a run that was stopped or timed out), unless disarmed. A picture's node
/// starts another node (`media-run`) that dropping the child alone would leave running.
struct GroupKill(Option<u32>);

impl Drop for GroupKill {
    fn drop(&mut self) {
        #[cfg(unix)]
        if let Some(pid) = self.0 {
            let _ = std::process::Command::new("kill").args(["-s", "KILL", "--"]).arg(format!("-{pid}")).stdout(Stdio::null()).stderr(Stdio::null()).status();
        }
        #[cfg(not(unix))]
        let _ = self.0;
    }
}

/// Runs a prepared command with `stdin_text` on its stdin, reading its whole stdout, for at most `limit`.
/// The process (and, on unix, its whole group) is killed when this future is dropped or the time is up.
///
/// # Errors
/// A sentence when it cannot start, fails to run, or runs out of time.
pub async fn run_script(mut cmd: Command, stdin_text: &str, limit: Duration) -> Result<ScriptOut, String> {
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    #[cfg(unix)]
    cmd.process_group(0);
    let mut child = cmd.spawn().map_err(|e| format!("could not start the picture script: {e}"))?;
    let mut group = GroupKill(child.id());
    let stdin = child.stdin.take();
    let bytes = stdin_text.as_bytes().to_vec();
    let write = async move {
        if let Some(mut s) = stdin {
            let _ = s.write_all(&bytes).await;
            let _ = s.shutdown().await;
        }
    };
    let run = async { tokio::join!(write, child.wait_with_output()).1 };
    match tokio::time::timeout(limit, run).await {
        Ok(Ok(out)) => {
            group.0 = None;
            Ok(ScriptOut { code: out.status.code(), stdout: String::from_utf8_lossy(&out.stdout).into_owned() })
        }
        Ok(Err(e)) => Err(format!("the picture script failed: {e}")),
        Err(_) => Err(format!("the picture took longer than {} minutes", limit.as_secs() / 60)),
    }
}

/// The last JSON line of the script's stdout (`{"ok":true,"file":…}` or `{"ok":false,"error":…}`).
#[must_use]
pub fn parse_image_stdout(stdout: &str, code: Option<i32>) -> ImageOutcome {
    let last = stdout.lines().rev().map(str::trim).filter(|l| !l.is_empty()).find_map(|l| serde_json::from_str::<serde_json::Value>(l).ok().filter(|v| v.get("ok").is_some()));
    let Some(v) = last else {
        return ImageOutcome::failed(format!("the picture was not made (the script exited with {})", code.map_or_else(|| "no code".to_owned(), |c| c.to_string())));
    };
    if v["ok"] == true
        && let Some(f) = v["file"].as_str().filter(|f| !f.is_empty())
    {
        return ImageOutcome { file: Some(PathBuf::from(f)), error: None };
    }
    let error = v["error"].as_str().filter(|e| !e.trim().is_empty()).map_or_else(|| "the picture was not made".to_owned(), |e| cap(e.lines().next().unwrap_or(e), 400));
    ImageOutcome::failed(error)
}

fn image_ext(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        _ => None,
    }
}

/// The paid seat: kun draws it, so there is no script, node or key on this computer. Works on every system.
pub(super) async fn hub_picture(job: &ImageJob) -> ImageOutcome {
    let (bytes, ext) = match crate::network::picture::draw(&job.prompt, job.ratio.as_deref(), PICTURE_MAX).await {
        Ok(picture) => picture,
        Err(why) => return ImageOutcome::failed(why),
    };
    let file = job.out.join(format!("picture.{ext}"));
    match tokio::fs::write(&file, bytes).await {
        Ok(()) => ImageOutcome { file: Some(file), error: None },
        Err(e) => ImageOutcome::failed(format!("the picture could not be saved: {e}")),
    }
}

/// `file` as a picture inside `dir`: it must exist, be a regular image file and canonicalize to a path
/// under `dir` (a link or `..` that leaves it is refused). Returns the canonical path.
#[must_use]
pub fn inside(dir: &Path, file: &Path) -> Option<PathBuf> {
    let root = dir.canonicalize().ok()?;
    let real = file.canonicalize().ok()?;
    (real.starts_with(&root) && real.is_file() && image_ext(&real).is_some()).then_some(real)
}

/// `bus_picture`: the picture at `path` as a `data:` URL, only when it is a png, jpg or webp under `root`
/// and at most 12 MB.
#[must_use]
pub fn picture_data_url(root: &Path, path: &str) -> Option<String> {
    use base64::Engine as _;
    let real = inside(root, Path::new(path))?;
    let meta = std::fs::metadata(&real).ok()?;
    if meta.len() > PICTURE_MAX {
        return None;
    }
    let mime = image_ext(&real)?;
    let bytes = std::fs::read(&real).ok()?;
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

/// Makes the picture and checks the file: it must be an image that canonicalizes to inside the job's folder.
pub(super) async fn make_picture<R: Runner>(runner: &R, job: &ImageJob) -> Result<PathBuf, String> {
    let _ = std::fs::create_dir_all(&job.out);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;
        let _ = std::fs::set_permissions(&job.out, std::fs::Permissions::from_mode(0o700));
    }
    let out = runner.image(job).await;
    if let Some(e) = out.error {
        return Err(e);
    }
    let file = out.file.ok_or_else(|| "the picture was not made".to_owned())?;
    inside(&job.out, &file).ok_or_else(|| "the picture is not inside its folder, so it is not used".to_owned())
}
