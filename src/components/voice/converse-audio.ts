// voice — live voice mode's two audio halves: the speaker (reply chunks played gap-free, with a level for the orb)
// and the microphone (the AudioWorklet tap of live.ts, batched ~100 ms into voice_converse_feed). Not server actions.
import { conversePlayback, converseFeed } from "./converse-actions"
import { batchSamples, createSeqQueue, decodePcm16, rmsOf } from "./converse-pure"

export interface Speaker {
  /** Queue a reply chunk (any order within a turn; it plays in seq order). */
  push: (turn: number, seq: number, sampleRate: number, pcmBase64: string) => void
  /** No more chunks for this turn: play whatever is still held. */
  done: (turn: number) => void
  /** Drop everything now: scheduled sources stop, held chunks are forgotten. */
  stop: () => void
  /** Output level 0..1 for the orb (RMS of what is audible now). */
  level: () => number
  playing: () => boolean
  close: () => void
}

const LEAD = 0.03 // s of head start for the first chunk
const FADE = 0.012 // s: stop() ramps down this fast, never longer than 50 ms

/** One AudioContext for playback. `onPlaying` fires on every audible/silent transition (also sent to Rust by `session`). */
export function createSpeaker(session: number, onPlaying?: (playing: boolean) => void): Speaker {
  const ctx = new AudioContext()
  const gain = ctx.createGain()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 512
  gain.connect(analyser)
  analyser.connect(ctx.destination)
  const buf = new Float32Array(analyser.fftSize)
  const queue = createSeqQueue<{ pcm: Float32Array; rate: number }>()
  const sources = new Set<AudioBufferSourceNode>()
  let at = 0
  let on = false

  const set = (v: boolean) => {
    if (v === on) return
    on = v
    onPlaying?.(v)
    void conversePlayback(session, v).catch(() => {})
  }

  const play = (items: { pcm: Float32Array; rate: number }[]) => {
    if (!items.length) return
    if (ctx.state === "suspended") void ctx.resume().catch(() => {})
    gain.gain.cancelScheduledValues(ctx.currentTime)
    gain.gain.setValueAtTime(1, ctx.currentTime)
    for (const it of items) {
      if (!it.pcm.length) continue
      const b = ctx.createBuffer(1, it.pcm.length, it.rate)
      b.copyToChannel(it.pcm as Float32Array<ArrayBuffer>, 0)
      const src = ctx.createBufferSource()
      src.buffer = b
      src.connect(gain)
      const start = Math.max(at, ctx.currentTime + (sources.size ? 0 : LEAD))
      src.start(start)
      at = start + b.duration
      sources.add(src)
      src.onended = () => {
        sources.delete(src)
        if (!sources.size) set(false)
      }
      set(true)
    }
  }

  return {
    push(turn, seq, sampleRate, pcmBase64) {
      play(queue.push(turn, seq, { pcm: decodePcm16(pcmBase64), rate: sampleRate }))
    },
    done(turn) {
      play(queue.flush(turn))
    },
    stop() {
      queue.drop()
      const now = ctx.currentTime
      gain.gain.cancelScheduledValues(now)
      gain.gain.setValueAtTime(gain.gain.value, now)
      gain.gain.linearRampToValueAtTime(0, now + FADE)
      for (const s of sources) {
        s.onended = null
        try {
          s.stop(now + FADE)
        } catch {
          /* already ended */
        }
      }
      sources.clear()
      at = 0
      set(false)
    },
    level() {
      if (!on) return 0
      analyser.getFloatTimeDomainData(buf)
      return Math.min(1, rmsOf(buf) * 3)
    },
    playing: () => on,
    close() {
      this.stop()
      void ctx.close().catch(() => {})
    },
  }
}

const WORKLET = `class Tap extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0] && inputs[0][0]; if (c) this.port.postMessage(c.slice(0)); return true }
}
registerProcessor("kun-tap-converse", Tap)`

export interface Mic {
  /** Muted: the track is disabled and nothing is fed. */
  setMuted: (muted: boolean) => void
  stop: () => Promise<void>
}

/** Opens the microphone and streams ~100 ms batches of mono f32 to Rust. Rejects when the mic is refused. */
export async function startMic(session: number, onError?: (e: unknown) => void): Promise<Mic> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  })
  const ctx = new AudioContext()
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }))
  try {
    await ctx.audioWorklet.addModule(url)
  } finally {
    URL.revokeObjectURL(url)
  }
  const source = ctx.createMediaStreamSource(stream)
  const node = new AudioWorkletNode(ctx, "kun-tap-converse")
  const rate = ctx.sampleRate
  const want = batchSamples(rate)
  let pending: Float32Array[] = []
  let have = 0
  let muted = false
  let live = true
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    if (!live || muted) return
    pending.push(e.data)
    have += e.data.length
    if (have < want) return
    const out = new Float32Array(have)
    let k = 0
    for (const c of pending) {
      out.set(c, k)
      k += c.length
    }
    pending = []
    have = 0
    converseFeed(session, out, rate).catch((err) => onError?.(err))
  }
  source.connect(node)
  return {
    setMuted(m) {
      muted = m
      stream.getAudioTracks().forEach((t) => (t.enabled = !m))
      if (m) {
        pending = []
        have = 0
      }
    },
    async stop() {
      live = false
      source.disconnect()
      node.disconnect()
      stream.getTracks().forEach((t) => t.stop())
      await ctx.close().catch(() => {})
    },
  }
}
