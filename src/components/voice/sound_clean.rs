//! Takes Kun's own voice and the room's noise out of the microphone: WebRTC's audio processing in plain Rust (`sonora`,
//! BSD-3-Clause: `machine/licenses/sonora/`). It works on 10 ms at a time, at each device's own rate, and gives 16 kHz.
//!
//! No automatic gain: it lifted what is left of Kun's voice by up to 15 dB, over the level the detectors count as speech.

use std::collections::VecDeque;

use sonora::{
    AudioProcessing, Config, StreamConfig,
    config::{EchoCanceller, NoiseSuppression},
};

use crate::voice::audio::WHISPER_HZ;

/// 10 ms of the cleaned microphone.
const OUT: usize = WHISPER_HZ as usize / 100;

pub(super) struct Clean {
    apm: AudioProcessing,
    mic: StreamConfig,
    far: StreamConfig,
    mic_in: VecDeque<f32>,
    far_in: VecDeque<f32>,
    frame: Vec<f32>,
    unused: Vec<f32>,
}

impl Clean {
    /// # Errors
    /// A rate 10 ms of which is no whole number of samples.
    pub(super) fn new(mic_rate: u32, far_rate: u32) -> Result<Self, String> {
        for rate in [mic_rate, far_rate] {
            if !(8_000..=192_000).contains(&rate) || !rate.is_multiple_of(100) {
                return Err(format!("a sound device runs at {rate} Hz"));
            }
        }
        let config = Config { echo_canceller: Some(EchoCanceller::default()), noise_suppression: Some(NoiseSuppression::default()), ..Config::default() };
        let (mic, far) = (StreamConfig::new(mic_rate, 1), StreamConfig::new(far_rate, 1));
        let apm = AudioProcessing::builder().config(config).capture_config(mic).render_config(far).build();
        Ok(Self { apm, mic, far, mic_in: VecDeque::new(), far_in: VecDeque::new(), frame: Vec::new(), unused: vec![0.0; far.num_frames()] })
    }

    /// What the speaker was given.
    pub(super) fn far(&mut self, pcm: impl Iterator<Item = f32>) {
        self.far_in.extend(pcm);
    }

    /// What the microphone heard.
    pub(super) fn near(&mut self, pcm: impl Iterator<Item = f32>) {
        self.mic_in.extend(pcm);
    }

    /// Cleans every whole 10 ms that is here onto `out`. The two sides take turns, so an engine that was held up does not
    /// give the canceller a burst of one and then of the other.
    pub(super) fn run(&mut self, out: &mut Vec<f32>) {
        loop {
            let far = take(&mut self.far_in, self.far.num_frames(), &mut self.frame);
            #[cfg(test)]
            if far {
                tape("far", &self.frame);
            }
            if far && let Err(e) = self.apm.process_render_f32(&[&self.frame], &mut [&mut self.unused]) {
                tracing::debug!("voice sound: the played side was refused: {e}");
            }
            let near = take(&mut self.mic_in, self.mic.num_frames(), &mut self.frame);
            if near {
                #[cfg(test)]
                tape("near", &self.frame);
                let mut clean = [0.0; OUT];
                let to = StreamConfig::new(WHISPER_HZ, 1);
                match self.apm.process_capture_f32_with_config(&[&self.frame], &self.mic, &to, &mut [&mut clean]) {
                    Ok(()) => out.extend(clean),
                    Err(e) => tracing::debug!("voice sound: the microphone was refused: {e}"),
                }
            }
            if !far && !near {
                return;
            }
        }
    }
}

/// The real-room test keeps both sides as they came, to try the canceller on them again: `$KUN_ROOM_TAPE.near` and `.far`.
#[cfg(test)]
fn tape(side: &str, frame: &[f32]) {
    use std::io::Write as _;
    if let Ok(to) = std::env::var("KUN_ROOM_TAPE") {
        let bytes: Vec<u8> = frame.iter().flat_map(|s| s.to_le_bytes()).collect();
        std::fs::File::options().create(true).append(true).open(format!("{to}.{side}")).unwrap().write_all(&bytes).unwrap();
    }
}

/// Moves the first `n` samples into `frame`, when there are that many.
fn take(from: &mut VecDeque<f32>, n: usize, frame: &mut Vec<f32>) -> bool {
    if from.len() < n {
        return false;
    }
    frame.clear();
    frame.extend(from.drain(..n));
    true
}
