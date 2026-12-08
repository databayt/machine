use crate::{
    pool::{
        model::PoolJob,
        params::{self, Params, RenderFormat},
    },
    settings::ShareSettings,
};

// ---- what is installed here ----------------------------------------------------------------------

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Tools {
    pub whisper: bool,
    pub ffmpeg: bool,
    pub blender: bool,
}

/// Kinds whose tools are installed (transcribe needs whisper and ffmpeg for the wav).
#[must_use]
pub fn kinds_available(t: &Tools) -> Vec<String> {
    let mut out = Vec::new();
    if t.whisper && t.ffmpeg {
        out.push("transcribe".to_owned());
    }
    if t.blender {
        out.push("render".to_owned());
    }
    if t.ffmpeg {
        out.push("encode".to_owned());
    }
    out
}

/// What the rules look at: the opt-in and the machine right now. `None` means the reading failed,
/// and an unknown power or idle reading never counts as eligible.
#[derive(Debug, Clone, Default)]
pub struct Snapshot {
    pub share: ShareSettings,
    pub on_ac: Option<bool>,
    pub idle_secs: Option<f64>,
    pub ram_free: Option<f64>,
    pub disk_free: Option<f64>,
    pub has_gpu: Option<bool>,
    pub tools: Tools,
    /// The whisper model files found (`ggml-base.bin`, …).
    pub models: Vec<String>,
    /// The doctor is red here (a core step missing): not eligible, whatever the server says.
    pub doctor_red: bool,
}

/// Why the machine may not claim anything now.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Why {
    Off,
    NoKinds,
    Battery,
    Active,
    Unknown,
    /// The doctor is red: "Run the doctor in Setup".
    Doctor,
}

impl Why {
    #[must_use]
    pub const fn code(self) -> &'static str {
        match self {
            Self::Off => "off",
            Self::NoKinds => "no-kinds",
            Self::Battery => "battery",
            Self::Active => "active",
            Self::Unknown => "unknown",
            Self::Doctor => "doctor",
        }
    }
}

/// The machine-level gate: opted in, on mains, and idle for `idleMinutes`.
///
/// # Errors
/// The first rule that fails.
pub fn gate(s: &Snapshot) -> Result<(), Why> {
    if !s.share.enabled {
        return Err(Why::Off);
    }
    if s.share.kinds.is_empty() {
        return Err(Why::NoKinds);
    }
    if s.doctor_red {
        return Err(Why::Doctor);
    }
    match s.on_ac {
        None => return Err(Why::Unknown),
        Some(false) => return Err(Why::Battery),
        Some(true) => {}
    }
    let idle = s.idle_secs.ok_or(Why::Unknown)?;
    if idle < f64::from(s.share.idle_minutes) * 60.0 {
        return Err(Why::Active);
    }
    Ok(())
}

/// Whether one queued job fits this machine: a kind it accepts and has the tool for, valid
/// parameters, a model for transcribe, and RAM, disk and GPU for its needs.
///
/// # Errors
/// A short reason, for the log.
pub fn job_fits(job: &PoolJob, s: &Snapshot) -> Result<(), String> {
    if job.status != "queued" {
        return Err("not queued".into());
    }
    if !s.share.kinds.contains(&job.kind) || !kinds_available(&s.tools).contains(&job.kind) {
        return Err("kind not accepted here".into());
    }
    let p = params::validate(&job.kind, &job.params)?;
    match &p {
        Params::Transcribe { model, .. } => {
            let have = match model {
                Some(m) => s.models.contains(&format!("ggml-{m}.bin")),
                None => !s.models.is_empty(),
            };
            if !have {
                return Err("no whisper model for this job".into());
            }
        }
        Params::Render { format: RenderFormat::Mp4, .. } if !s.tools.ffmpeg => return Err("ffmpeg is needed for mp4".into()),
        _ => {}
    }
    let inputs: f64 = job.inputs.iter().map(|f| to_f64(f.size)).sum();
    let needs = job.needs.clone().unwrap_or_default();
    // With no stated need, room for the inputs, the work copy and the outputs.
    let disk = needs.disk_bytes.unwrap_or(inputs * 3.0);
    if s.disk_free.is_some_and(|free| free < disk) {
        return Err("not enough disk".into());
    }
    if let (Some(ram), Some(free)) = (needs.ram_bytes, s.ram_free)
        && free < ram
    {
        return Err("not enough memory".into());
    }
    if needs.gpu == Some(true) && s.has_gpu == Some(false) {
        return Err("a GPU is needed".into());
    }
    Ok(())
}

#[allow(clippy::cast_precision_loss)]
fn to_f64(n: u64) -> f64 {
    n as f64
}
