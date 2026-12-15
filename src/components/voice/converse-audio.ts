// voice — live voice mode's two audio halves: the speaker (reply chunks played gap-free, with a level for the orb)
// and the microphone (the AudioWorklet tap of live.ts, batched ~100 ms into voice_converse_feed). Not server actions.
import { conversePlayback, converseFeed } from "./converse-actions"
import { batchSamples, createSeqQueue, decodePcm16, rmsOf } from "./converse-pure"
import { MIC_RETRY_MS, NO_SOUND_MS, errorNameOf, isMicRetryable, type MicFault } from "./mic-pure"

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

/** `NEXT_PUBLIC_VOICE_AGC=off pnpm tauri dev`: a run without the browser's automatic gain, to compare recordings (EVAL.md). */
const AGC = process.env.NEXT_PUBLIC_VOICE_AGC !== "off"

const CONSTRAINTS: MediaStreamConstraints = {
  audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: AGC },
}

/** getUserMedia, with one more try after a short wait when the device is busy. The rejection is let through as it is. */
async function openStream(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia(CONSTRAINTS)
  } catch (err) {
    if (!isMicRetryable(errorNameOf(err))) throw err
    await new Promise((r) => setTimeout(r, MIC_RETRY_MS))
    return navigator.mediaDevices.getUserMedia(CONSTRAINTS)
  }
}

/**
 * Opens the microphone and streams ~100 ms batches of mono f32 to Rust. Rejects with the browser's own error (read its
 * `name`) when the mic is refused. `onFault(fault)` says the mic is dead for a reason; `onFault(null)` says it recovered.
 */
export async function startMic(session: number, onError?: (e: unknown) => void, onFault?: (fault: MicFault | null) => void): Promise<Mic> {
  let stream = await openStream()
  let ctx: AudioContext | null = null
  try {
    ctx = new AudioContext()
    if (ctx.state === "suspended") void ctx.resume().catch(() => {})
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }))
    try {
      await ctx.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop())
    void ctx?.close().catch(() => {})
    throw err
  }
  const audio = ctx
  let source = audio.createMediaStreamSource(stream)
  const node = new AudioWorkletNode(audio, "kun-tap-converse")
  const rate = audio.sampleRate
  const want = batchSamples(rate)
  let pending: Float32Array[] = []
  let have = 0
  let muted = false
  let live = true
  let sent = 0
  let faulted = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let reopened = false

  const raise = (f: MicFault) => {
    faulted = true
    onFault?.(f)
  }
  // The worklet posts frames even in a silent room: no batch at all means a suspended context or a dead stream.
  const watch = () => {
    timer = setTimeout(() => {
      if (!live || sent > 0) return
      if (muted) return watch()
      raise("no_sound")
    }, NO_SOUND_MS)
  }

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
    sent += 1
    if (faulted) {
      faulted = false
      onFault?.(null)
    }
    converseFeed(session, out, rate).catch((err) => onError?.(err))
  }

  const onEnded = () => {
    if (!live || reopened) return
    reopened = true // once: a second loss is the person's to fix
    const old = source
    openStream().then(
      (next) => {
        if (!live) return void next.getTracks().forEach((t) => t.stop())
        stream = next
        old.disconnect()
        source = audio.createMediaStreamSource(next)
        source.connect(node)
        next.getAudioTracks().forEach((t) => (t.enabled = !muted))
        if (audio.state === "suspended") void audio.resume().catch(() => {})
      },
      () => {
        if (live) raise("missing")
      },
    )
  }
  const track = stream.getAudioTracks()[0]
  track?.addEventListener("ended", onEnded)

  source.connect(node)
  watch()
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
      clearTimeout(timer)
      track?.removeEventListener("ended", onEnded)
      node.port.onmessage = null
      source.disconnect()
      node.disconnect()
      stream.getTracks().forEach((t) => t.stop())
      await audio.close().catch(() => {})
    },
  }
}
