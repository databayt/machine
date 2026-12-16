// Dictation timing: marks set by the dictation keys and the live recorder, one console.debug line per dictation, and one
// row of numbers in the turn log on this computer (turnlog.rs): never the words.
import { logTurn } from "./turn-actions"
import { dictationRow } from "./turn-pure"

/** Last mark's time by name (ms since page start), or null. */
const markAt = (name: string) => performance.getEntriesByName(name, "mark").at(-1)?.startTime ?? null
export const span = (from: string, to: string) => {
  const a = markAt(from)
  const b = markAt(to)
  return a !== null && b !== null && b >= a ? Math.round(b - a) : null
}

/** What the dictation in flight was: its language, speech model and length. Ids and numbers only. */
export interface DictationMeta {
  lang?: string
  model?: string
  audioMs?: number
  /** Taken at release, before a next recording moves the marks (turnlog.rs `StageMs`). */
  micMs?: number
  draftMs?: number
  stoppedMs?: number
  decodeMs?: number
  /** The words were decoded in the pause before the release. */
  early?: boolean
}
/** A span for the row: absent, never null. */
export const measured = (from: string, to: string) => span(from, to) ?? undefined
let last: DictationMeta = {}

/** The words are in the box: marks the moment and remembers what was dictated, for the turn log. */
export function markText(meta: DictationMeta): void {
  performance.mark("voice-text")
  last = meta
}

/** One line per dictation: press to first audio, release to words in the box, release to cleanup. */
export function logTiming(cleaned: boolean): void {
  const t = { toTextMs: span("voice-release", "voice-text"), toCleanedMs: span("voice-release", "voice-cleaned"), cleaned }
  if (t.toTextMs !== null) performance.measure("voice-to-text", "voice-release", "voice-text")
  console.debug("[voice] timing", t)
  const release = markAt("voice-release")
  const text = markAt("voice-text")
  if (release === null || text === null || text < release) return
  // A cleanup mark older than this release belongs to the dictation before it.
  const done = markAt("voice-cleaned")
  void logTurn(dictationRow({ release, text, cleaned: done !== null && done >= text ? done : undefined }, last))
}
