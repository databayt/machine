// voice — a recording that can also be read while it runs: the live draft. It keeps the captured chunks so a rolling
// partial can send the last seconds to whisper (base model, greedy; Rust drops a partial while one runs), then the
// whole clip is transcribed once at stop. Not server actions. `actions.ts` stays as it is.
import { isTauri } from "@tauri-apps/api/core"

import { transcribe, type TranscribeOptions, type VoiceLang } from "./actions"
import { EARLY_MAX_SECONDS, pauseWatch } from "./early-pure"
import { setLevel } from "./level"
import { PARTIAL_EVERY_MS, PARTIAL_FIRST_LOOK_MS, PARTIAL_HURRY_SECONDS, PARTIAL_MIN_SECONDS, PARTIAL_RETRY_MS, PARTIAL_SECONDS, agree, allSamples, draftLang, draftOf, draftText, levelOf, secondsOf, tailSamples } from "./live-pure"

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
  /** The person paused: the clip so far, to decode before the release. The next pause waits for this one to settle. */
  onPause?: (pcm: Float32Array, sampleRate: number) => Promise<unknown>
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
  const sampleRate = ctx.sampleRate
  const pause = pauseWatch(sampleRate)
  let early = false // an early decode is running
  let squares = 0
  let counted = 0
  setLevel(0)
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    if (!chunks.length) performance.mark("voice-first-chunk") // press -> first audio: the microphone's real start
    chunks.push(e.data)
    for (const v of e.data) squares += v * v
    counted += e.data.length
    const paused = pause.feed(e.data)
    if (paused && !early && o.onPause && secondsOf(chunks, sampleRate) <= EARLY_MAX_SECONDS) {
      early = true
      pause.offered()
      void o.onPause(allSamples(chunks), sampleRate).catch(() => {}).finally(() => {
        early = false
      })
    }
    if (counted >= ctx.sampleRate / 20) {
      setLevel(levelOf(squares, counted))
      squares = counted = 0
    }
  }
  source.connect(node)

  let live = true
  let inFlight = false
  // Local agreement: words two consecutive partials share are committed and never rewritten.
  let committed = ""
  let prevPartial = ""
  // Auto-detect until the language is clear; nothing is committed before that, so a wrong guess is not kept.
  let locked: "ar" | "en" | null = null
  let sent = false
  let drafted = false
  const show = (text: string) => {
    if (!drafted) performance.mark("voice-draft") // the first grey words, for the turn log
    drafted = true
    o.onDraft(text)
  }
  const tick = () => {
    const seconds = secondsOf(chunks, sampleRate)
    if (!live || inFlight || !isTauri() || seconds < PARTIAL_MIN_SECONDS) return
    inFlight = sent = true
    const pcm = tailSamples(chunks, sampleRate, PARTIAL_SECONDS)
    const asked = locked
    transcribe(pcm, sampleRate, { lang: asked ?? "auto", ...o.context, partial: true })
      .then((r) => {
        const d = live ? draftOf(r.text) : null
        if (!d) return
        if (!asked) {
          const guess = draftLang(r.language, seconds, o.lang)
          locked = guess.lock
          if (guess.show) show(d)
          return
        }
        const next = agree(prevPartial, d, committed)
        committed = next.committed
        prevPartial = d
        show(draftText(next.committed, next.tail))
      })
      .catch(() => {})
      .finally(() => {
        inFlight = false
      })
  }
  let timer: ReturnType<typeof setTimeout>
  const loop = () => {
    tick()
    const hurry = !drafted && secondsOf(chunks, sampleRate) < PARTIAL_HURRY_SECONDS
    timer = setTimeout(loop, !hurry ? PARTIAL_EVERY_MS : sent ? PARTIAL_RETRY_MS : PARTIAL_FIRST_LOOK_MS)
  }
  timer = setTimeout(loop, PARTIAL_FIRST_LOOK_MS)

  return {
    stop: async () => {
      live = false
      node.port.onmessage = null // a chunk still on its way must not bring the bar back
      setLevel(null)
      clearTimeout(timer)
      source.disconnect()
      node.disconnect()
      stream.getTracks().forEach((t) => t.stop())
      await ctx.close()
      return { pcm: allSamples(chunks), sampleRate }
    },
  }
}
