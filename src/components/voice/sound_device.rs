//! The system's own microphone and speakers through `cpal`: `CoreAudio` on a Mac, WASAPI on Windows. The callbacks only
//! move samples between the device and the rings (`sound_wire.rs`).

use std::sync::Arc;

use cpal::{
    Device, DeviceId, ErrorKind, FromSample, SampleFormat, SizedSample, Stream, StreamConfig, SupportedStreamConfig,
    traits::{DeviceTrait as _, HostTrait as _, StreamTrait as _},
};
use rtrb::Producer;

use super::wire::{Keep, Output, Ports, Room, Wire, rings};

/// The devices that are open, to see when the system's are others.
#[derive(Default)]
pub(super) struct Devices(Option<Pair>);

type Pair = (Option<DeviceId>, Option<DeviceId>);

fn now() -> Pair {
    let host = cpal::default_host();
    (host.default_input_device().and_then(|d| d.id().ok()), host.default_output_device().and_then(|d| d.id().ok()))
}

/// Whether the person refused Kun the microphone. macOS still opens a refused one and gives zeros, so it is asked: the
/// page then has the sound, and its message says where to allow it. `false` before macOS 14, which has no such question.
#[cfg(target_os = "macos")]
#[allow(unsafe_code)]
fn refused() -> bool {
    use objc2::{msg_send, rc::Retained, runtime::{AnyClass, NSObject}};
    /// `AVAudioApplicationRecordPermissionDenied`.
    const DENIED: isize = 0x6465_6e79;
    let Some(class) = AnyClass::get(c"AVAudioApplication") else { return false };
    // SAFETY: both are documented: `sharedInstance` gives an object that is never null, `recordPermission` an NSInteger.
    unsafe {
        let app: Retained<NSObject> = msg_send![class, sharedInstance];
        let answer: isize = msg_send![&app, recordPermission];
        answer == DENIED
    }
}

/// Windows refuses to open it, with an error.
#[cfg(not(target_os = "macos"))]
fn refused() -> bool {
    false
}

fn failed(what: &str) -> impl Fn(cpal::Error) -> String {
    move |e| format!("the {what} would not open: {e}")
}

impl Room for Devices {
    fn open(&mut self) -> Result<Ports, String> {
        if refused() {
            return Err("the microphone is not allowed".into());
        }
        let host = cpal::default_host();
        self.0 = Some(now());
        let input = host.default_input_device().ok_or("there is no microphone")?;
        let output = host.default_output_device().ok_or("there is no speaker")?;
        let heard = input.default_input_config().map_err(failed("microphone"))?;
        let said = output.default_output_config().map_err(failed("speaker"))?;
        rings(heard.sample_rate(), said.sample_rate(), |mic, out, wire| {
            let speaker = open_speaker(&output, &said, out, &wire)?;
            let mic = open_mic(&input, &heard, mic, &wire)?;
            speaker.play().map_err(failed("speaker"))?;
            mic.play().map_err(failed("microphone"))?;
            Ok(Box::new(Streams { mic, _speaker: speaker }))
        })
    }

    fn changed(&mut self) -> bool {
        self.0.as_ref() != Some(&now())
    }
}

struct Streams {
    mic: Stream,
    _speaker: Stream,
}

impl Keep for Streams {
    fn mic(&self, on: bool) {
        if let Err(e) = if on { self.mic.play() } else { self.mic.pause() } {
            tracing::debug!("voice sound: the microphone: {e}");
        }
    }
}

/// A late buffer, a refused priority and a route the system already followed go on by themselves; the rest do not.
fn on_error(wire: &Arc<Wire>) -> impl FnMut(cpal::Error) + Send + 'static {
    let wire = Arc::clone(wire);
    move |e| {
        if !matches!(e.kind(), ErrorKind::Xrun | ErrorKind::RealtimeDenied | ErrorKind::DeviceChanged) {
            wire.break_off();
        }
    }
}

fn open_mic(device: &Device, found: &SupportedStreamConfig, to: Producer<f32>, wire: &Arc<Wire>) -> Result<Stream, String> {
    match found.sample_format() {
        SampleFormat::F32 => mic::<f32>(device, found.config(), to, wire),
        SampleFormat::I32 => mic::<i32>(device, found.config(), to, wire),
        SampleFormat::I16 => mic::<i16>(device, found.config(), to, wire),
        other => Err(format!("the microphone's format ({other}) is not supported")),
    }
}

fn mic<T: SizedSample>(device: &Device, config: StreamConfig, mut to: Producer<f32>, wire: &Arc<Wire>) -> Result<Stream, String>
where
    f32: FromSample<T>,
{
    let channels = usize::from(config.channels.max(1));
    let share = 1.0 / f32::from(config.channels.max(1));
    let heard = move |data: &[T], _: &cpal::InputCallbackInfo| {
        for frame in data.chunks_exact(channels) {
            let _ = to.push(frame.iter().map(|s| f32::from_sample_(*s)).sum::<f32>() * share);
        }
    };
    device.build_input_stream(config, heard, on_error(wire), None).map_err(failed("microphone"))
}

fn open_speaker(device: &Device, found: &SupportedStreamConfig, from: Output, wire: &Arc<Wire>) -> Result<Stream, String> {
    match found.sample_format() {
        SampleFormat::F32 => speaker::<f32>(device, found.config(), from, wire),
        SampleFormat::I32 => speaker::<i32>(device, found.config(), from, wire),
        SampleFormat::I16 => speaker::<i16>(device, found.config(), from, wire),
        other => Err(format!("the speaker's format ({other}) is not supported")),
    }
}

fn speaker<T: SizedSample + FromSample<f32>>(device: &Device, config: StreamConfig, mut from: Output, wire: &Arc<Wire>) -> Result<Stream, String> {
    let channels = usize::from(config.channels.max(1));
    let play = move |data: &mut [T], _: &cpal::OutputCallbackInfo| {
        from.fill(data.len() / channels, |i, s| data[i * channels..(i + 1) * channels].fill(T::from_sample_(s)));
    };
    device.build_output_stream(config, play, on_error(wire), None).map_err(failed("speaker"))
}
