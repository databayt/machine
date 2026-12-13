// voice — a recording that can also be read while it runs: the live draft. It keeps the captured chunks so a rolling
// partial can send the last seconds to whisper (base model, greedy; Rust drops a partial while one runs), then the
// whole clip is transcribed once at stop. Not server actions. `actions.ts` stays as it is.
import { isTauri } from "@tauri-apps/api/core"

import { transcribe, type TranscribeOptions, type VoiceLang } from "./actions"
import { setLevel } from "./level"
import { PARTIAL_EVERY_MS, PARTIAL_MIN_SECONDS, PARTIAL_SECONDS, agree, draftOf, draftText, levelOf, secondsOf, tailSamples } from "./live-pure"

const WORKLET = `class Tap extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0] && inputs[0][0]; if (c) this.port.postMessage(c.slice(0)); return true }
}
registerProcessor("kun-tap-live", Tap)`

export interface LiveRecording {
  /** Stops the microphone and the draft loop; returns everything captured. */
  stop: () => Promise<{ pcm: Float32Array; sampleRate: number }>
}

export interface LiveOptions {
  lang: VoiceLang
  /** What the chat is about (hotwords): department, repo, sub-department, block. */
  context: Pick<TranscribeOptions, "dept" | "repo" | "sub" | "block">
  /** The draft changed (committed words + the unstable tail of the last ≤20 s). */
  onDraft: (text: string) => void
}

/** Starts the microphone and the rolling draft. A partial that fails (busy, no model) is ignored; the next one tries again. */
export async function startLiveRecording(o: LiveOptions): Promise<LiveRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
  const ctx = new AudioContext()
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }))
  try {
    await ctx.audioWorklet.addModule(url)
  } finally {
    URL.revokeObjectURL(url)
  }
  const source = ctx.createMediaStreamSource(stream)
  const node = new AudioWorkletNode(ctx, "kun-tap-live")
  const chunks: Float32Array[] = []
  let squares = 0
  let counted = 0
  setLevel(0)
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    if (!chunks.length) performance.mark("voice-first-chunk") // press -> first audio: the microphone's real start
    chunks.push(e.data)
    for (const v of e.data) squares += v * v
    counted += e.data.length
    if (counted >= ctx.sampleRate / 20) {
      setLevel(levelOf(squares, counted))
      squares = counted = 0
    }
  }
  source.connect(node)
  const sampleRate = ctx.sampleRate

  let live = true
  let inFlight = false
  // Local agreement: words two consecutive partials share are committed and never rewritten.
  let committed = ""
  let prevPartial = ""
  const tick = () => {
    if (!live || inFlight || !isTauri() || secondsOf(chunks, sampleRate) < PARTIAL_MIN_SECONDS) return
    inFlight = true
    const pcm = tailSamples(chunks, sampleRate, PARTIAL_SECONDS)
    transcribe(pcm, sampleRate, { lang: o.lang, ...o.context, partial: true })
      .then((r) => {
        const d = live ? draftOf(r.text) : null
        if (!d) return
        const next = agree(prevPartial, d, committed)
        committed = next.committed
        prevPartial = d
        o.onDraft(draftText(next.committed, next.tail))
      })
      .catch(() => {})
      .finally(() => {
        inFlight = false
      })
  }
  const timer = setInterval(tick, PARTIAL_EVERY_MS)

  return {
    stop: async () => {
      live = false
      node.port.onmessage = null // a chunk still on its way must not bring the bar back
      setLevel(null)
      clearInterval(timer)
      source.disconnect()
      node.disconnect()
      stream.getTracks().forEach((t) => t.stop())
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
