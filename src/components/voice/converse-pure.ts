// voice — the pure part of live voice mode (machine#183): the event type of CONVERSE.md, the phase machine, the
// transcript model, the PCM decoder and the reply-audio ordering. No React, no IPC
// (node --test src/components/voice/converse-pure.test.ts).

/** What the Rust turn loop sends (CONVERSE.md). Every event carries `session`. */
export type ConverseEvent = { session: number } & (
  | { kind: "level"; rms: number }
  | { kind: "interim"; text: string }
  | { kind: "user_final"; turn: number; text: string; lang: string; replaces?: number | null }
  | { kind: "thinking"; turn: number }
  | { kind: "reply_delta"; turn: number; text: string }
  | { kind: "reply_audio"; turn: number; seq: number; sample_rate: number; pcm: string }
  | { kind: "output"; playing: boolean; level: number }
  | { kind: "reply_done"; turn: number; source: "haiku" | "local" | "none" }
  | { kind: "barge_in"; turn: number; heard?: string | null }
  | { kind: "handed_off"; turn: number; dept: string; text: string }
  | { kind: "silent_input" }
  | { kind: "notice"; text: string }
  | { kind: "error"; msg: string }
  | { kind: "closed" }
)

export type ConversePhase = "idle" | "listening" | "thinking" | "speaking" | "closed"

export interface ConverseLine {
  who: "you" | "kun"
  text: string
  /** `you`: false while the words are still grey (interim). `kun`: false until the turn's reply is done. */
  final: boolean
  /** The turn a `kun` line (or a firmed `you` line) belongs to. */
  turn?: number
}

export interface ConverseState {
  phase: ConversePhase
  lines: ConverseLine[]
  /** The turn in flight (last user_final). */
  turn: number
  /** Mic level, 0..1-ish, from `level` events. */
  level: number
  /** Shown once. */
  error: string | null
  /** 2 s of dead mic. */
  silent: boolean
  /** The brain asked for real work. */
  handoff: { dept: string; text: string; turn: number } | null
}

export const initialState: ConverseState = { phase: "idle", lines: [], turn: 0, level: 0, error: null, silent: false, handoff: null }

/** Rust calls the microphone dead while every sample is below 1e-4 (`session_vad.rs` `DEAD`): a level at or above it is a live mic. */
export const ALIVE_RMS = 0.0001

/** Session started: the mic is open, the loop is waiting for words. */
export const START = { kind: "start" } as const
export type ConverseAction = ConverseEvent | typeof START

const lastIsInterim = (lines: readonly ConverseLine[]) => {
  const l = lines[lines.length - 1]
  return !!l && l.who === "you" && !l.final
}

/** The phase machine and the transcript, one event at a time. Never mutates. */
export function reduce(s: ConverseState, ev: ConverseAction): ConverseState {
  if (s.phase === "closed" && ev.kind !== "start") return s
  switch (ev.kind) {
    case "start":
      return { ...initialState, phase: "listening" }
    case "level":
      return { ...s, level: ev.rms, silent: ev.rms >= ALIVE_RMS ? false : s.silent }
    case "interim": {
      const text = ev.text.trim()
      const base = lastIsInterim(s.lines) ? s.lines.slice(0, -1) : s.lines
      const lines = text ? [...base, { who: "you" as const, text, final: false }] : base
      // Speaking over a reply is a barge-in (it arrives as its own event); interim words while thinking change nothing.
      return { ...s, lines, silent: false, phase: s.phase === "idle" ? "listening" : s.phase }
    }
    case "user_final": {
      const kept = lastIsInterim(s.lines) ? s.lines.slice(0, -1) : s.lines
      // A pause split a sentence: this turn continues an earlier one, whose lines (and cancelled reply) give way.
      const base = ev.replaces == null ? kept : kept.filter((l) => l.turn !== ev.replaces)
      const text = ev.text.trim()
      const lines = text ? [...base, { who: "you" as const, text, final: true, turn: ev.turn }] : base
      // Words that were heard end an earlier error's time on screen: it said that something did not work, and this did.
      return { ...s, lines, turn: ev.turn, phase: text ? "thinking" : "listening", silent: false, error: text ? null : s.error }
    }
    case "thinking":
      return { ...s, phase: "thinking", turn: Math.max(s.turn, ev.turn) }
    case "reply_delta": {
      if (ev.turn < s.turn) return s // a stale turn after a barge-in
      const i = s.lines.findIndex((l) => l.who === "kun" && l.turn === ev.turn)
      const lines =
        i < 0
          ? [...s.lines, { who: "kun" as const, text: ev.text, final: false, turn: ev.turn }]
          : s.lines.map((l, j) => (j === i ? { ...l, text: l.text + ev.text } : l))
      return { ...s, lines, phase: s.phase === "thinking" ? "speaking" : s.phase }
    }
    case "reply_audio":
      if (ev.turn < s.turn) return s
      return { ...s, phase: "speaking" }
    case "reply_done": {
      const lines = s.lines.map((l) => (l.who === "kun" && l.turn === ev.turn ? { ...l, final: true } : l))
      return { ...s, lines, phase: ev.turn >= s.turn && (s.phase === "speaking" || s.phase === "thinking") ? "listening" : s.phase }
    }
    case "barge_in": {
      // `heard`: what was heard of a reply cut short (empty: none of it).
      const lines = s.lines.map((l) => (l.who === "kun" && l.turn === ev.turn ? { ...l, text: ev.heard ?? l.text, final: true } : l))
      return { ...s, lines, phase: "listening", turn: Math.max(s.turn, ev.turn) }
    }
    case "handed_off":
      return { ...s, handoff: { dept: ev.dept, text: ev.text, turn: ev.turn } }
    case "silent_input":
      return { ...s, silent: true }
    case "output":
    case "notice":
      return s // shown by the page, not part of the transcript
    case "error":
      return { ...s, error: ev.msg }
    case "closed":
      return { ...s, phase: "closed", level: 0 }
  }
}

/** The finished lines of a transcript: no grey interim words, no empty ones. */
export const finalLines = (lines: readonly ConverseLine[]): ConverseLine[] => lines.filter((l) => l.text.trim() && (l.final || l.who === "kun"))

/** Base64 of little-endian i16 mono PCM → floats in [-1, 1). */
export function decodePcm16(b64: string): Float32Array {
  const bin = atob(b64)
  const n = bin.length >> 1
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)
    if (v & 0x8000) v -= 0x10000
    out[i] = v / 32768
  }
  return out
}

/** Root-mean-square of samples. */
export function rmsOf(x: ArrayLike<number>): number {
  if (!x.length) return 0
  let sum = 0
  for (let i = 0; i < x.length; i++) sum += x[i] * x[i]
  return Math.sqrt(sum / x.length)
}

/** How many samples ≈ 100 ms at a rate: the mic batch size. */
export const batchSamples = (rate: number): number => Math.max(128, Math.round(rate / 10))

/**
 * Reply audio arrives tagged `seq` per turn; it plays in `seq` order. A chunk is released when it is the next
 * expected one; a gap that stays open (≥ MAX_HELD later chunks waiting) is skipped rather than stalling the voice.
 * `flush` releases what is left in order (reply_done); `drop` forgets a turn (barge-in).
 */
export const MAX_HELD = 4

export interface SeqQueue<T> {
  push(turn: number, seq: number, item: T): T[]
  flush(turn: number): T[]
  drop(turn?: number): void
}

export function createSeqQueue<T>(): SeqQueue<T> {
  const turns = new Map<number, { next: number; held: Map<number, T> }>()
  const state = (turn: number) => {
    let t = turns.get(turn)
    if (!t) turns.set(turn, (t = { next: 0, held: new Map() }))
    return t
  }
  const drain = (t: { next: number; held: Map<number, T> }, out: T[]) => {
    while (t.held.has(t.next)) {
      out.push(t.held.get(t.next)!)
      t.held.delete(t.next)
      t.next++
    }
  }
  return {
    push(turn, seq, item) {
      const t = state(turn)
      if (seq < t.next) return [] // late duplicate
      t.held.set(seq, item)
      const out: T[] = []
      drain(t, out)
      if (t.held.size >= MAX_HELD) {
        // A hole that does not fill: skip to the smallest held chunk.
        t.next = Math.min(...t.held.keys())
        drain(t, out)
      }
      return out
    },
    flush(turn) {
      const t = turns.get(turn)
      if (!t) return []
      const out = [...t.held.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v)
      turns.delete(turn)
      return out
    },
    drop(turn) {
      if (turn === undefined) turns.clear()
      else turns.delete(turn)
    },
  }
}

/**
 * The short name of the screen a pathname is: the language segment (`en`, `ar`) dropped, the rest without its slashes;
 * `home` for none. Undefined when the name is not a plain path (a space, a query character, over 64 characters).
 */
export function screenOf(pathname: string): string | undefined {
  const parts = pathname.split("/").filter((p) => p !== "")
  if (parts[0] === "en" || parts[0] === "ar") parts.shift()
  const name = parts.join("/") || "home"
  return /^[A-Za-z0-9._/-]{1,64}$/.test(name) ? name : undefined
}

/**
 * A small fingerprint of the chat as the page last saw it: private or not, the count, the length of all the text, and
 * the last message's role and length. Equal fingerprints mean nothing new needs to cross to Rust. The total is there
 * because the page hands over a capped tail: once the cap is reached the count stops moving.
 */
export function chatSignature(chat: readonly { role: string; text: string }[] | null): string {
  if (chat === null) return "private"
  const last = chat[chat.length - 1]
  const total = chat.reduce((n, m) => n + m.text.length, 0)
  return `${chat.length}:${total}:${last ? `${last.role}:${last.text.length}` : "-"}`
}
