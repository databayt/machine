//! The Smart Turn model behind [`TurnJudge`]: its file, its loading and one run.

use std::{
    path::{Path, PathBuf},
    sync::{
        Arc, OnceLock,
        atomic::{AtomicBool, Ordering},
    },
};

use tract_onnx::prelude::*;

use super::{
    Judge, TurnJudge,
    mel::{FRAMES, MELS, Mel},
};
use crate::voice::{ear::fetch, model};

const FILE: &str = "smart-turn-v3.2.onnx";
const URL: &str = "https://huggingface.co/pipecat-ai/smart-turn-v3/resolve/f766f81d3cfdf7737ac64aad813d91bbfd56bf93/smart-turn-v3.2-gpu.onnx";
const SIZE: u64 = 32_411_198;
const SHA256: &str = "ab8dc64b88713f90b571c15b714bd1330e6c883cad8763dacf65c9376dc539be";

fn path() -> PathBuf {
    model::models_dir().join(FILE)
}

fn ready() -> bool {
    std::fs::metadata(path()).is_ok_and(|m| m.len() == SIZE)
}

type Plan = Arc<RunnableModel<TypedFact, Box<dyn TypedOp>>>;

pub(super) struct SmartTurn {
    plan: Plan,
    mel: Mel,
}

impl SmartTurn {
    /// # Errors
    /// The file is missing or is not the model.
    pub(super) fn load(path: &Path) -> TractResult<Self> {
        // The file names its batch size in the shapes it stores, and tract cannot make that name 1: it works them out itself.
        let onnx = tract_onnx::onnx().with_ignore_value_info(true).with_ignore_output_shapes(true);
        let model = onnx.model_for_path(path)?.with_input_fact(0, InferenceFact::dt_shape(f32::datum_type(), tvec!(1, MELS, FRAMES)))?;
        Ok(Self { plan: model.into_optimized()?.into_runnable()?, mel: Mel::default() })
    }
}

impl TurnJudge for SmartTurn {
    fn finished(&self, pcm: &[f32]) -> Option<f32> {
        let input = tract_ndarray::Array3::from_shape_vec((1, MELS, FRAMES), self.mel.compute(pcm)).ok()?.into_tensor();
        let out = self.plan.run(tvec!(input.into())).ok()?;
        let p = *out.first()?.to_plain_array_view::<f32>().ok()?.iter().next()?;
        p.is_finite().then(|| p.clamp(0.0, 1.0))
    }
}

/// The model once it is loaded; a file that would not load is not tried again.
static MODEL: OnceLock<Option<SmartTurn>> = OnceLock::new();
static LOADING: AtomicBool = AtomicBool::new(false);
static FETCHING: AtomicBool = AtomicBool::new(false);

struct App;

impl TurnJudge for App {
    fn finished(&self, pcm: &[f32]) -> Option<f32> {
        if MODEL.get().is_none() {
            load_soon();
        }
        MODEL.get()?.as_ref()?.finished(pcm)
    }
}

/// Loads the model on a thread of its own when its file is there. A no-op while one is loading or after one loaded.
fn load_soon() {
    if MODEL.get().is_some() || !ready() || LOADING.swap(true, Ordering::AcqRel) {
        return;
    }
    let work = || {
        MODEL.get_or_init(|| SmartTurn::load(&path()).inspect_err(|e| tracing::warn!("voice turns: the turn model would not load: {e}")).ok());
        LOADING.store(false, Ordering::Release);
    };
    if std::thread::Builder::new().name("kun-turn-judge".into()).spawn(work).is_err() {
        LOADING.store(false, Ordering::Release);
    }
}

pub(super) fn app() -> Judge {
    fetch::missing(ready(), fetch::Wanted { what: "turn model", url: URL, size: SIZE, sha256: SHA256, path: path(), flight: &FETCHING });
    load_soon();
    Arc::new(App)
}

#[cfg(test)]
#[path = "turn_judge_test.rs"]
mod tests;
