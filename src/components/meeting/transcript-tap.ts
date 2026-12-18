// meeting — listening to voices: one AudioContext, and for each person a MediaStreamSource into an AudioWorklet that posts
// mono f32 frames, batched to ~100 ms. The audio is only read: nothing is connected to the speakers, so no voice plays twice.
import { Batcher, batchSamples } from "./transcript-pure"

const NAME = "kun-tap-meeting"
const WORKLET = `class Tap extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0] && inputs[0][0]; if (c) this.port.postMessage(c.slice(0)); return true }
}
registerProcessor("${NAME}", Tap)`

interface Tap {
  source: MediaStreamAudioSourceNode
  node: AudioWorkletNode
  batcher: Batcher
  /** The id of the track it listens to. */
  track: string
  send: (pcm: Float32Array) => void
}

export class Taps {
  private readonly ctx: AudioContext
  private readonly ready: Promise<void>
  private readonly taps = new Map<string, Tap>()
  private readonly feed: (identity: string, name: string, pcm: Float32Array, rate: number) => void
  private closed = false

  /** Call it from the click: a context made later may start suspended. */
  constructor(feed: (identity: string, name: string, pcm: Float32Array, rate: number) => void) {
    this.feed = feed
    this.ctx = new AudioContext()
    void this.ctx.resume().catch(() => undefined)
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }))
    this.ready = this.ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url))
    this.ready.catch(() => undefined)
  }

  /** Listens to `track` as `identity`, in place of whatever it listened to before. Rejects when the worklet cannot load. */
  async attach(identity: string, name: string, track: MediaStreamTrack): Promise<void> {
    await this.ready
    if (this.closed) return
    this.detach(identity)
    const rate = this.ctx.sampleRate
    const batcher = new Batcher(batchSamples(rate))
    const send = (pcm: Float32Array) => this.feed(identity, name, pcm, rate)
    const source = this.ctx.createMediaStreamSource(new MediaStream([track]))
    const node = new AudioWorkletNode(this.ctx, NAME)
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      const batch = batcher.push(e.data)
      if (batch) send(batch)
    }
    source.connect(node)
    this.taps.set(identity, { source, node, batcher, track: track.id, send })
  }

  /** Stops listening to `identity`; what is held is sent first. */
  detach(identity: string): void {
    const t = this.taps.get(identity)
    if (!t) return
    this.taps.delete(identity)
    t.source.disconnect()
    t.node.port.onmessage = null
    t.node.disconnect()
    const rest = t.batcher.flush()
    if (rest) t.send(rest)
  }

  /** Who is listened to now, and through which track. */
  attached(): Map<string, string> {
    return new Map([...this.taps].map(([id, t]) => [id, t.track]))
  }

  async close(): Promise<void> {
    this.closed = true
    for (const id of [...this.taps.keys()]) this.detach(id)
    await this.ctx.close().catch(() => undefined)
  }
}
