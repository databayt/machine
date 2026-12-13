// Dictation timing: marks set by the mic button and the live recorder, one console.debug line per dictation.

/** Last mark's time by name (ms since page start), or null. */
const markAt = (name: string) => performance.getEntriesByName(name, "mark").at(-1)?.startTime ?? null
const span = (from: string, to: string) => {
  const a = markAt(from)
  const b = markAt(to)
  return a !== null && b !== null && b >= a ? Math.round(b - a) : null
}

/** One line per dictation: press to first audio, release to words in the box, release to cleanup. */
export function logTiming(cleaned: boolean) {
  const t = { firstAudioMs: span("voice-press", "voice-first-chunk"), toTextMs: span("voice-release", "voice-text"), toCleanedMs: span("voice-release", "voice-cleaned"), cleaned }
  if (t.toTextMs !== null) performance.measure("voice-to-text", "voice-release", "voice-text")
  console.debug("[voice] timing", t)
}
