#![allow(clippy::cast_possible_truncation)]
use super::*;

/// A WAV with `samples` as 16-bit frames of `channels` channels.
fn wav(channels: u16, rate: u32, samples: &[i16], data_size: Option<u32>, extra_chunk: bool) -> Vec<u8> {
    let data: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
    let mut out = b"RIFF".to_vec();
    out.extend((36 + data.len() as u32).to_le_bytes());
    out.extend(b"WAVE");
    if extra_chunk {
        out.extend(b"LIST");
        out.extend(3u32.to_le_bytes());
        out.extend([1, 2, 3, 0]); // three bytes and one of padding
    }
    out.extend(b"fmt ");
    out.extend(16u32.to_le_bytes());
    out.extend(1u16.to_le_bytes());
    out.extend(channels.to_le_bytes());
    out.extend(rate.to_le_bytes());
    out.extend((rate * u32::from(channels) * 2).to_le_bytes());
    out.extend((channels * 2).to_le_bytes());
    out.extend(16u16.to_le_bytes());
    out.extend(b"data");
    out.extend(data_size.unwrap_or(data.len() as u32).to_le_bytes());
    out.extend(data);
    out
}

#[test]
fn a_mono_wav_gives_its_samples_and_rate() {
    let s = parse_wav(&wav(1, 24_000, &[1, -2, 300], None, false)).unwrap();
    assert_eq!(s, Speech { pcm: vec![1, -2, 300], sample_rate: 24_000 });
}

#[test]
fn chunks_before_fmt_and_data_are_skipped() {
    let s = parse_wav(&wav(1, 22_050, &[5, 6], None, true)).unwrap();
    assert_eq!((s.pcm, s.sample_rate), (vec![5, 6], 22_050));
}

#[test]
fn an_unset_data_size_runs_to_the_end() {
    let s = parse_wav(&wav(1, 24_000, &[1, 2, 3], Some(u32::MAX), false)).unwrap();
    assert_eq!(s.pcm, [1, 2, 3]);
}

#[test]
fn stereo_keeps_the_first_channel() {
    let s = parse_wav(&wav(2, 24_000, &[1, 100, 2, 200], None, false)).unwrap();
    assert_eq!(s.pcm, [1, 2]);
}

#[test]
fn what_is_not_a_16_bit_pcm_wav_is_refused() {
    assert!(parse_wav(b"hello").is_err());
    assert!(parse_wav(&wav(1, 24_000, &[], None, false)[..30]).is_err());
    let mut float = wav(1, 24_000, &[1, 2], None, false);
    float[20] = 3; // format 3: IEEE float
    assert!(parse_wav(&float).is_err());
}

#[test]
fn a_sentence_gets_its_pause_as_silence_and_an_empty_one_stays_empty() {
    let mut speech = Speech { pcm: vec![5, -5], sample_rate: 24_000 };
    pad_silence(&mut speech, 0.12);
    assert_eq!(speech.pcm.len(), 2 + 2_880, "0.12 s at 24 kHz");
    assert_eq!(&speech.pcm[..2], &[5, -5]);
    assert!(speech.pcm[2..].iter().all(|s| *s == 0));
    let mut none = Speech { pcm: Vec::new(), sample_rate: 24_000 };
    pad_silence(&mut none, 0.12);
    assert_eq!(none.pcm.len(), 0);
}
