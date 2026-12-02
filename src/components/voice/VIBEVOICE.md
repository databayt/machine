# VibeVoice worker contract

Status: client only, off by default. kun's pool allow-list (`POOL_KINDS` in
`kun/src/lib/machine/contract.ts`) is `transcribe | render | encode`, so a job of kind
`stt.vibevoice` is refused today and the app falls back to whisper with one log line.
To turn it on: add `stt.vibevoice` to kun's `POOL_KINDS` + params schema, run a worker below,
then set `{"engine":"auto","remote":true}` in `~/.kun/machine/voice.json`.

## What Microsoft ships (verified 2026-12-02)
- `microsoft/VibeVoice-ASR` (7B/9B BF16): one pass over up to 60 min of audio (64K tokens),
  51 languages, output "Who (Speaker), When (Timestamps), What (Content)", user-supplied hotwords/context.
  <https://huggingface.co/microsoft/VibeVoice-ASR> · <https://github.com/microsoft/VibeVoice>
- Also `VibeVoice-ASR-Streaming-7B` and a CPU `VibeVoice-ASR-BitNet` (VibeASR.cpp); vLLM serving is supported.
- Runtime: Python, NVIDIA GPU (docs verify the NVIDIA PyTorch container 24.07 to 25.12, flash-attn).
  <https://github.com/microsoft/VibeVoice/blob/main/docs/vibevoice-asr.md>
- Not verified: how hotwords reach the model. The docs say it is supported, but the demo script
  `demo/vibevoice_asr_inference_from_file.py` has no hotwords flag (flags: `--model_path`,
  `--audio_files`, `--audio_dir`, `--batch_size`, `--max_new_tokens`, `--device` ...). The worker must pass
  them through the processor's context input; read the model card / arXiv 2601.18184 before wiring.

## Job (what the app sends)
`POST /api/machine/pool` `{ kind:"stt.vibevoice", params:{ lang:"ar"|"en"|null, hotwords:string[<=60] },
files:[{name:"audio.wav", contentType:"audio/wav"}], needs:{gpu:true} }`. Input: 16 kHz mono 16-bit WAV, <= 25 MB.

## Output (what the worker uploads, one JSON file)
`{ "segments":[{ "start_time":0.0, "end_time":4.2, "speaker_id":0, "text":"..." }] }` or `{ "text":"..." }`.
The app joins segment texts in order. Segment field names follow the demo's printer (`start_time`, `end_time`,
`speaker_id`, `text`).

## Worker sample (official repo)
```
git clone https://github.com/microsoft/VibeVoice.git && cd VibeVoice && pip install -e .
python demo/vibevoice_asr_inference_from_file.py --model_path microsoft/VibeVoice-ASR --audio_files audio.wav
```
