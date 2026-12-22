// voice — the TS face of mod.rs, plus microphone capture. Not server actions.
// Capture happens in the webview (getUserMedia + AudioWorklet, mono f32 at the context's
// native rate); Rust resamples to 16 kHz and runs whisper. Nothing leaves the computer.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"

import { spokenText } from "./speech"
import type { ModelEvent, Transcript, VoiceStatus } from "./types"

export type VoiceLang = "ar" | "en" | "auto"

export async function voiceStatus(): Promise<VoiceStatus | null> {
  if (!isTauri()) return null
  return invoke<VoiceStatus>("plugin:voice|voice_status")
}

/** `base` (~142 MB, the default — fast on a CPU-only laptop) or `small` (~465 MB, slower, more accurate). */
export type VoiceModel = "base" | "small"

export async function downloadModel(onProgress: (e: ModelEvent) => void, model?: VoiceModel): Promise<void> {
  if (!isTauri()) return
  const channel = new Channel<ModelEvent>()
  channel.onmessage = onProgress
  await invoke("plugin:voice|download_model", { model: model ?? null, onProgress: channel })
}

/** What a transcription may be told: the language and model, and what the chat is about (hotwords). */
export type TranscribeOptions = {
  lang?: VoiceLang
  model?: VoiceModel
  /** The department whose phrases lead the hotwords. */
  dept?: string
  repo?: string
  sub?: string
  block?: string
  /** A live draft: base model, one greedy pass; Rust refuses it at once when another draft is running. */
  partial?: boolean
  /** A decode of the start of dictation `early` while it still records: kept in Rust for its release (`early.rs`). */
  early?: string
  /** The whole clip of dictation `take`: Rust answers with its early text when nothing was said after it. */
  take?: string
  /** A private chat: the audio stays on this computer and is never saved as an eval clip. */
  private?: boolean
}

export async function transcribe(
  pcm: Float32Array,
  sampleRate: number,
  lang: VoiceLang | TranscribeOptions,
  model?: VoiceModel,
  /** Optional: the department whose phrases lead the hotwords. */
  department?: string,
): Promise<Transcript> {
  const o: TranscribeOptions = typeof lang === "string" ? { lang, model, dept: department } : lang
  const body = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  return invoke<Transcript>("plugin:voice|transcribe", body, {
    headers: {
      "x-rate": String(sampleRate),
      "x-lang": o.lang ?? "auto",
      ...(o.model ? { "x-model": o.model } : {}),
      ...(o.dept ? { "x-dept": o.dept } : {}),
      ...(o.repo ? { "x-repo": o.repo } : {}),
      ...(o.sub ? { "x-sub": o.sub } : {}),
      ...(o.block ? { "x-block": o.block } : {}),
      ...(o.partial ? { "x-partial": "1" } : {}),
      ...(o.early ? { "x-early": o.early } : {}),
      ...(o.take ? { "x-take": o.take } : {}),
      ...(o.private ? { "x-private": "1" } : {}),
    },
  })
}

/** Loads the speech models (the final one and the draft's) without transcribing anything. */
export async function voiceWarm(model?: VoiceModel): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:voice|transcribe", new Uint8Array(0), { headers: { "x-warm": "1", ...(model ? { "x-model": model } : {}) } })
}

export async function speak(text: string, lang: "ar" | "en"): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:voice|speak", { text, lang })
}

/** Reads the start of a reply aloud: markdown, code and links dropped, the first two sentences (≤ 300 chars). */
export async function speakReply(text: string, lang: string): Promise<void> {
  const said = spokenText(text)
  if (!said) return
  await speak(said, lang === "ar" ? "ar" : "en")
}

export async function stopSpeaking(): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:voice|stop_speaking")
}

export type VoiceEngine = "auto" | "whisper" | "vibevoice"

export async function voiceEngine(): Promise<VoiceEngine> {
  if (!isTauri()) return "auto"
  return invoke<VoiceEngine>("plugin:voice|voice_engine")
}

export async function setVoiceEngine(engine: VoiceEngine): Promise<void> {
  if (!isTauri()) return
  await invoke("plugin:voice|set_voice_engine", { engine })
}

// Collects mono samples; the worklet is inlined as a Blob so no extra file is served.
const WORKLET = `class Tap extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0] && inputs[0][0]; if (c) this.port.postMessage(c.slice(0)); return true }
}
registerProcessor("kun-tap", Tap)`

export interface Recording {
  /** Stops the microphone and returns everything captured. */
  stop: () => Promise<{ pcm: Float32Array; sampleRate: number }>
}

/** Opens the microphone as dictation does. `onSound` gets every batch as it arrives (a level bar). */
export async function startRecording(onSound?: (batch: Float32Array) => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  })
  const ctx = new AudioContext()
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }))
  try {
    await ctx.audioWorklet.addModule(url)
  } finally {
    URL.revokeObjectURL(url)
  }
  const source = ctx.createMediaStreamSource(stream)
  const node = new AudioWorkletNode(ctx, "kun-tap")
  const chunks: Float32Array[] = []
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    chunks.push(e.data)
    onSound?.(e.data)
  }
  source.connect(node)
  return {
    stop: async () => {
      source.disconnect()
      node.disconnect()
      stream.getTracks().forEach((t) => t.stop())
      const sampleRate = ctx.sampleRate
      await ctx.close()
      const total = chunks.reduce((n, c) => n + c.length, 0)
      const pcm = new Float32Array(total)
      let at = 0
      for (const c of chunks) {
        pcm.set(c, at)
        at += c.length
      }
      return { pcm, sampleRate }
    },
  }
}

/** A dictation began: the process that will fix it starts now, so the fix lands soon after the words. */
export async function voiceCleanReady(dept: string): Promise<void> {
  if (isTauri()) await invoke("plugin:chat|voice_clean_ready", { department: dept })
}

/**
 * A dictation with its speech-recognition errors fixed (one fast Claude turn, 10 s at most), or null
 * when the raw text should stand: a private department, a free route, empty or long text, a failure,
 * or an answer that is a rewrite. Never rejects.
 */
export async function voiceClean(text: string, dept: string): Promise<string | null> {
  if (!isTauri() || !text.trim()) return null
  try {
    return await invoke<string | null>("plugin:chat|voice_clean", { text, department: dept })
  } catch {
    return null
  }
}
