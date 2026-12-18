// meeting — the transcript's pure logic (no React, no LiveKit, no Tauri): node --test src/components/meeting/transcript-pure.test.ts

/** The LiveKit data topic on which a person says "I am transcribing this meeting". */
export const TOPIC = "kun.transcribing"

/** While transcribing, the announcement is sent again this often, so a person whose data channel opened late still hears it. */
export const ANNOUNCE_EVERY_MS = 20_000

/** The longest name an announcement may carry. */
const BY_MAX = 80

export interface Announce {
  on: boolean
  by: string
}

/** The payload of one announcement. */
export function announceBytes(on: boolean, by: string): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(on ? { on: true, by: by.slice(0, BY_MAX) } : { on: false }))
}

/** What a data message says, or null when it is not an announcement (anyone in the room can send anything). */
export function parseAnnounce(payload: Uint8Array): Announce | null {
  try {
    const v: unknown = JSON.parse(new TextDecoder().decode(payload))
    if (typeof v !== "object" || v === null) return null
    const o = v as Record<string, unknown>
    if (typeof o.on !== "boolean") return null
    return { on: o.on, by: typeof o.by === "string" ? o.by.slice(0, BY_MAX) : "" }
  } catch {
    return null
  }
}

/** Who is transcribing: participant identity to the name they gave. */
export type Announcers = ReadonlyMap<string, string>

/** The announcers after a message from `identity` (a message without a sender, or one that is not an announcement, changes nothing). */
export function applyAnnounce(state: Announcers, identity: string | null | undefined, msg: Announce | null): Announcers {
  if (!identity || !msg) return state
  const next = new Map(state)
  if (msg.on) next.set(identity, msg.by || identity)
  else next.delete(identity)
  return next.size === state.size && [...next].every(([k, v]) => state.get(k) === v) ? state : next
}

/** The announcers after `identity` left the room. */
export function dropAnnouncer(state: Announcers, identity: string): Announcers {
  if (!state.has(identity)) return state
  const next = new Map(state)
  next.delete(identity)
  return next
}

/** Samples in about 100 ms of audio at `rate`. */
export const batchSamples = (rate: number): number => Math.max(1, Math.round(rate / 10))

/** Collects the worklet's small frames into batches of `want` samples. */
export class Batcher {
  private parts: Float32Array[] = []
  private have = 0
  private readonly want: number

  constructor(want: number) {
    this.want = want
  }

  /** The batch when this frame completes one, else null. */
  push(frame: Float32Array): Float32Array | null {
    this.parts.push(frame)
    this.have += frame.length
    return this.have >= this.want ? this.flush() : null
  }

  /** Whatever is held, or null when nothing is. */
  flush(): Float32Array | null {
    if (!this.have) return null
    const out = new Float32Array(this.have)
    let k = 0
    for (const p of this.parts) {
      out.set(p, k)
      k += p.length
    }
    this.parts = []
    this.have = 0
    return out
  }
}

export interface TapPlan {
  /** Identities whose audio must be connected (new, or the track under them changed). */
  attach: string[]
  /** Identities whose audio node must be dropped. */
  detach: string[]
  /** Identities that are gone for good: rust may free their place. */
  end: string[]
}

/** What to do so that the taps match the room: both maps go from participant identity to the id of the audio track. */
export function diffTaps(attached: ReadonlyMap<string, string>, wanted: ReadonlyMap<string, string>): TapPlan {
  const attach = [...wanted].filter(([id, track]) => attached.get(id) !== track).map(([id]) => id)
  const detach = [...attached].filter(([id, track]) => wanted.get(id) !== track).map(([id]) => id)
  const end = [...attached.keys()].filter((id) => !wanted.has(id))
  return { attach, detach, end }
}

/** A header value that survives HTTP: names may be Arabic, header values may not. */
export const headerValue = (s: string): string => encodeURIComponent(s)

/** `mm:ss`, or `h:mm:ss` from the first hour: how the panel shows a line's time. */
export function clockOf(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const [h, m, r] = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
  const two = (n: number) => String(n).padStart(2, "0")
  return h > 0 ? `${h}:${two(m)}:${two(r)}` : `${two(m)}:${two(r)}`
}

/** The name a speaker is listed under: the room's name, else the identity. */
export const speakerName = (name: string | undefined, identity: string): string => (name ?? "").trim().slice(0, 40) || identity

/** A line put where it was said: two speakers' sentences may finish in another order than they began. */
export function inTime<T extends { atMs: number }>(lines: readonly T[], line: T): T[] {
  const i = lines.findLastIndex((l) => l.atMs <= line.atMs) + 1
  return [...lines.slice(0, i), line, ...lines.slice(i)]
}
