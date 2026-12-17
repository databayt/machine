//! The microphone, recorded in Rust so it works while Kun is hidden. A recording is open only while the talk key is
//! down; it lives in memory and goes to the speech model on this computer.

use std::sync::{Arc, Mutex, PoisonError};

use cpal::{
    FromSample, SampleFormat, SizedSample, Stream, StreamConfig,
    traits::{DeviceTrait as _, HostTrait as _, StreamTrait as _},
};

use crate::voice::audio::MAX_SECS;

pub(super) struct Recording {
    stream: Stream,
    samples: Arc<Mutex<Vec<f32>>>,
    rate: u32,
}

fn failed(e: impl std::fmt::Display) -> String {
    format!("the microphone would not start: {e}")
}

impl Recording {
    /// Opens the system's microphone. The first time, macOS asks the person.
    ///
    /// # Errors
    /// A sentence for the person.
    pub(super) fn start() -> Result<Self, String> {
        let device = cpal::default_host().default_input_device().ok_or("there is no microphone")?;
        let found = device.default_input_config().map_err(failed)?;
        let config: StreamConfig = found.config();
        let samples = Arc::new(Mutex::new(Vec::new()));
        let out = Arc::clone(&samples);
        let stream = match found.sample_format() {
            SampleFormat::F32 => open::<f32>(&device, config, out),
            SampleFormat::I32 => open::<i32>(&device, config, out),
            SampleFormat::I16 => open::<i16>(&device, config, out),
            other => Err(format!("this microphone's format ({other}) is not supported")),
        }?;
        stream.play().map_err(failed)?;
        Ok(Self { stream, samples, rate: config.sample_rate })
    }

    /// Closes the microphone and gives what it heard, mono, with its rate.
    pub(super) fn finish(self) -> (Vec<f32>, u32) {
        drop(self.stream);
        (std::mem::take(&mut *self.samples.lock().unwrap_or_else(PoisonError::into_inner)), self.rate)
    }
}

fn open<T: SizedSample>(device: &cpal::Device, config: StreamConfig, out: Arc<Mutex<Vec<f32>>>) -> Result<Stream, String>
where
    f32: FromSample<T>,
{
    let channels = usize::from(config.channels.max(1));
    let most = usize::try_from(config.sample_rate.saturating_mul(MAX_SECS)).unwrap_or(usize::MAX);
    device
        .build_input_stream(
            config,
            move |data: &[T], _: &cpal::InputCallbackInfo| {
                let mut out = out.lock().unwrap_or_else(PoisonError::into_inner);
                let room = most.saturating_sub(out.len());
                out.extend(data.chunks_exact(channels).take(room).map(mono));
            },
            |e| tracing::warn!("microphone: {e}"),
            None,
        )
        .map_err(failed)
}

fn mono<T: SizedSample>(frame: &[T]) -> f32
where
    f32: FromSample<T>,
{
    let n = f32::from(u16::try_from(frame.len()).unwrap_or(1));
    frame.iter().map(|s| f32::from_sample_(*s)).sum::<f32>() / n
}

/// A microphone that is not allowed gives exact zeros; a quiet room never does.
pub(super) fn is_dead(samples: &[f32]) -> bool {
    samples.iter().all(|s| *s == 0.0)
}
