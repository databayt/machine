// voice — the pure part of the turn log: the two modes the page measures itself (dictation, and the reply to a dictated
// message) become one row each for `voice_turn_log` (turnlog.rs). Numbers and short ids only, never what was said.
// No Tauri, no React (node --test src/components/voice/turn-pure.test.ts).

import type { TurnRow } from "./types.ts"

/** What the page sends: Rust stamps the time, and `forced` is the conversation loop's own. */
export type TurnRowInput = Omit<TurnRow, "at" | "forced"> & { early?: boolean }

/** Whole milliseconds from `from` to `to`, never negative; undefined when either mark is missing. */
function offset(from: number, to: number | undefined): number | undefined {
  if (to === undefined || !Number.isFinite(to) || !Number.isFinite(from)) return undefined
  return Math.max(0, Math.round(to - from))
}

/** Only the keys that hold a value, so the wire never carries `undefined` or `null`. */
function defined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
}

/** A dictation: the clock starts when the mic is released. `release`, `text`, `cleaned` are `performance.now()` values. */
export function dictationRow(
  m: { release: number; text: number; cleaned?: number },
  meta: { lang?: string; model?: string; audioMs?: number; micMs?: number; draftMs?: number; stoppedMs?: number; decodeMs?: number; early?: boolean },
): TurnRowInput {
  const audio = meta.audioMs === undefined ? undefined : Math.max(0, Math.round(meta.audioMs))
  return defined({
    mode: "dictation" as const,
    lang: meta.lang,
    model: meta.model,
    audio_ms: audio,
    early: meta.early || undefined,
    ms: defined({
      transcript: offset(m.release, m.text),
      cleaned: offset(m.release, m.cleaned),
      mic: meta.micMs,
      first_draft: meta.draftMs,
      stopped: meta.stoppedMs,
      decode: meta.decodeMs,
    }),
  })
}

/**
 * The reply to a dictated message: the clock starts when the message is sent. `spoken` is when the reply was handed to
 * the voice (the OS voice does not say when its first sound comes out) and `speechEnd` when it finished.
 */
export function replyRow(
  m: { send: number; firstToken?: number; firstSentence?: number; spoken?: number; speechEnd?: number },
  meta: { gate?: string; lang?: string },
): TurnRowInput {
  return defined({
    mode: "reply" as const,
    lang: meta.lang,
    gate: meta.gate,
    ms: defined({
      first_token: offset(m.send, m.firstToken),
      first_sentence: offset(m.send, m.firstSentence),
      audio_ready: offset(m.send, m.spoken),
      audio_end: offset(m.send, m.speechEnd),
    }),
  })
}
