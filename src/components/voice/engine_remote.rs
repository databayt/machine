use std::{
    sync::Arc,
    time::{Duration, Instant},
};

use serde_json::{Value, json};

use super::{JOB_KIND, SttEngine};
use crate::voice::{Transcript, VoiceError, audio::WHISPER_HZ, clean_transcript, hotwords};

/// 16-bit mono PCM WAV of 16 kHz samples.
#[must_use]
pub fn encode_wav(pcm: &[f32]) -> Vec<u8> {
    let data_len = u32::try_from(pcm.len().saturating_mul(2)).unwrap_or(u32::MAX - 36);
    let mut out = Vec::with_capacity(44 + pcm.len() * 2);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_len).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // mono
    out.extend_from_slice(&WHISPER_HZ.to_le_bytes());
    out.extend_from_slice(&(WHISPER_HZ * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_len.to_le_bytes());
    for s in pcm {
        #[allow(clippy::cast_possible_truncation)]
        let v = (s.clamp(-1.0, 1.0) * f32::from(i16::MAX)) as i16;
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

/// The job parameters the worker reads.
#[must_use]
pub fn job_params(lang: Option<&str>, hotwords: &[String]) -> Value {
    json!({ "lang": lang, "hotwords": hotwords.iter().take(hotwords::MAX_WORDS).collect::<Vec<_>>() })
}

/// Reads the worker's output: `{ "segments": [{ "start_time", "end_time", "speaker_id", "text" }] }`
/// or `{ "text" }`. Segment texts are joined in order.
///
/// # Errors
/// When the output has neither shape or no words.
pub fn parse_output(raw: &str) -> Result<String, VoiceError> {
    let bad = || VoiceError::Model("vibevoice: unreadable output".into());
    let v: Value = serde_json::from_str(raw).map_err(|_| bad())?;
    let text = match v.get("segments").and_then(Value::as_array) {
        Some(segs) => segs.iter().filter_map(|s| s.get("text").and_then(Value::as_str)).collect::<Vec<_>>().join(" "),
        None => v.get("text").and_then(Value::as_str).ok_or_else(bad)?.to_owned(),
    };
    let text = clean_transcript(&text);
    if text.is_empty() { Err(VoiceError::Silence) } else { Ok(text) }
}

/// A `VibeVoice` worker reached through kun's compute pool: create the job, upload the WAV,
/// mark it ready, poll until done, read the output file.
pub struct VibeVoiceRemote {
    pub api: Arc<crate::network::api::HttpApi>,
    pub timeout: Duration,
    pub poll: Duration,
}

impl VibeVoiceRemote {
    /// # Errors
    /// When no kun sign-in exists on this computer.
    pub fn from_process() -> Result<Self, VoiceError> {
        let api = crate::network::api::HttpApi::from_process().map_err(|e| VoiceError::Model(e.to_string()))?;
        Ok(Self { api: Arc::new(api), timeout: Duration::from_mins(20), poll: Duration::from_secs(5) })
    }

    async fn run(&self, pcm: &[f32], lang: Option<&str>, hotwords: &[String], id: &mut Option<String>) -> Result<Transcript, VoiceError> {
        use crate::{
            network::api,
            pool::model::{CreateResponse, PoolList},
            tasks::upload,
        };
        let err = |e: &dyn std::fmt::Display| VoiceError::Model(format!("vibevoice: {e}"));
        let started = Instant::now();
        let wav = encode_wav(pcm);
        if wav.len() > 25 * 1024 * 1024 {
            return Err(VoiceError::Invalid("clip too long for one vibevoice job"));
        }
        let name = "audio.wav";
        let body = json!({
            "kind": JOB_KIND,
            "params": job_params(lang, hotwords),
            "files": [{ "name": name, "size": wav.len(), "contentType": "audio/wav" }],
            "needs": { "gpu": true },
        });
        let created: CreateResponse = api::post_json(&*self.api, "/api/machine/pool", &body).await.map_err(|e| err(&e))?;
        *id = Some(created.job.id.clone());
        let up = created.uploads.iter().find(|u| u.name == name).ok_or_else(|| err(&"no upload link"))?;
        let file = std::env::temp_dir().join(format!("kun-voice-{}-{}.wav", std::process::id(), created.job.id));
        tokio::fs::write(&file, &wav).await.map_err(|e| err(&e))?;
        let target = upload::UploadTarget {
            name: name.into(),
            key: String::new(),
            put_url: up.put_url.clone(),
            public_url: String::new(),
            content_type: "audio/wav".into(),
        };
        let client = upload::put_client().map_err(|e| err(&e))?;
        let put = upload::put_file(&client, &target, &file, wav.len() as u64, Arc::new(|_| {})).await;
        let _ = tokio::fs::remove_file(&file).await;
        put.map_err(|e| err(&e))?;
        api::post_json::<Value>(&*self.api, "/api/machine/pool/ready", &json!({ "id": created.job.id })).await.map_err(|e| err(&e))?;
        let deadline = Instant::now() + self.timeout;
        loop {
            tokio::time::sleep(self.poll).await;
            if Instant::now() > deadline {
                return Err(err(&"timed out"));
            }
            let list: PoolList = api::get_json(&*self.api, "/api/machine/pool").await.map_err(|e| err(&e))?;
            let Some(job) = list.mine.iter().find(|j| j.id == created.job.id) else { continue };
            match job.status.as_str() {
                "done" => {
                    let url = job.outputs.iter().flatten().find_map(|f| f.get_url.clone()).ok_or_else(|| err(&"no output"))?;
                    let raw = client.get(url).send().await.map_err(|e| err(&e))?.text().await.map_err(|e| err(&e))?;
                    let text = parse_output(&raw)?;
                    let language = lang.unwrap_or("auto").to_owned();
                    return Ok(Transcript { text, language, millis: u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX), early: false });
                }
                "failed" | "cancelled" => return Err(err(&format!("job {}", job.status))),
                _ => {}
            }
        }
    }
}

impl SttEngine for VibeVoiceRemote {
    async fn transcribe<'a>(&'a self, pcm16k: &'a [f32], lang: Option<&'a str>, hotwords: &'a [String]) -> Result<Transcript, VoiceError> {
        let mut id = None;
        let out = self.run(pcm16k, lang, hotwords, &mut id).await;
        if let (Err(_), Some(id)) = (&out, id) {
            let _ = crate::network::api::post_json::<Value>(&*self.api, "/api/machine/pool/cancel", &json!({ "id": id })).await;
        }
        out
    }
}
