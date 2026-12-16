// voice — the pure part of the live draft: which samples a rolling partial sends. No React, no IPC
// (node --test src/components/voice/live-pure.test.ts).

/** A partial sends at most this much of the end of the recording. */
export const PARTIAL_SECONDS = 20
/** A partial is attempted this often while recording (ms). */
export const PARTIAL_EVERY_MS = 1500
/** Less than this much audio is not worth a partial (seconds). */
export const PARTIAL_MIN_SECONDS = 0.6
/** Until the first words are on screen: how often to look for enough audio (ms)... */
export const PARTIAL_FIRST_LOOK_MS = 100
/** ...how soon to ask again when a partial came back with nothing (ms)... */
export const PARTIAL_RETRY_MS = 500
/** ...and for how long to keep hurrying (seconds): past this the recording is mostly silence. */
export const PARTIAL_HURRY_SECONDS = 4
/** A detected language is trusted for the rest of the recording once this much audio was behind it (seconds). */
export const DRAFT_LOCK_SECONDS = 2

/**
 * The drafts' language. They start on auto-detect, so Arabic spoken on an English screen drafts as Arabic.
 * `lock`: what the next partials are forced to; `show`: false for a guess that is neither language (short
 * Arabic is often heard as Persian or Urdu). Such a guess is asked again, and only after two seconds falls
 * back to the page's language.
 */
export function draftLang(heard: string, seconds: number, page: string): { lock: "ar" | "en" | null; show: boolean } {
  const sure = seconds >= DRAFT_LOCK_SECONDS
  if (heard !== "ar" && heard !== "en") return { lock: sure ? (page === "ar" ? "ar" : "en") : null, show: false }
  return { lock: sure ? heard : null, show: true }
}

/** The last `seconds` of the captured chunks as one array; fewer samples when the recording is shorter. */
export function tailSamples(chunks: readonly Float32Array[], sampleRate: number, seconds: number): Float32Array {
  const want = Math.max(0, Math.floor(sampleRate * seconds))
  let total = 0
  for (const c of chunks) total += c.length
  const take = Math.min(want, total)
  const out = new Float32Array(take)
  let skip = total - take
  let at = 0
  for (const c of chunks) {
    if (skip >= c.length) {
      skip -= c.length
      continue
    }
    const part = skip ? c.subarray(skip) : c
    out.set(part, at)
    at += part.length
    skip = 0
  }
  return out
}

/** Everything captured, as one array. */
export const allSamples = (chunks: readonly Float32Array[]): Float32Array => tailSamples(chunks, 1, Infinity)

/** Seconds of audio in the chunks. */
export function secondsOf(chunks: readonly Float32Array[], sampleRate: number): number {
  let total = 0
  for (const c of chunks) total += c.length
  return sampleRate > 0 ? total / sampleRate : 0
}

/** The draft to show for a partial answer: trimmed; null for an empty one (the last draft stays). */
export const draftOf = (text: string | null | undefined): string | null => (text && text.trim() ? text.trim() : null)

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")
const wordsOf = (s: string) => s.split(/\s+/).filter(Boolean)
const same = (a: string, b: string) => norm(a) === norm(b)

/**
 * The words of `next` that come after what `committed` already covers. A rolling window scrolls, so the end of
 * `committed` is found at the start of `next` (the longest overlap; one garbled leading word is skipped when the
 * overlap is 2+ words). No overlap means everything in `next` is new.
 */
function freshAfter(committed: readonly string[], next: readonly string[]): string[] {
  const top = Math.min(committed.length, next.length)
  for (let k = top; k >= 1; k--) {
    for (const skip of [0, 1]) {
      if (skip && k < 2) continue
      if (skip + k > next.length) continue
      const tailOfCommitted = committed.slice(committed.length - k)
      if (tailOfCommitted.every((w, i) => same(w, next[skip + i]))) return next.slice(skip + k)
    }
  }
  return [...next]
}

/**
 * Local agreement for a rolling partial: the words two consecutive partials share (after what is already
 * committed) become committed and are never rewritten; the rest is the unstable tail.
 */
export function agree(prevPartial: string, nextPartial: string, committed: string): { committed: string; tail: string } {
  const base = wordsOf(committed)
  const next = freshAfter(base, wordsOf(nextPartial))
  const prev = freshAfter(base, wordsOf(prevPartial))
  let n = 0
  while (n < prev.length && n < next.length && same(prev[n], next[n])) n++
  return { committed: [...base, ...next.slice(0, n)].join(" "), tail: next.slice(n).join(" ") }
}

/** What the box shows: the committed words, then the tail. */
export const draftText = (committed: string, tail: string): string => [committed, tail].filter(Boolean).join(" ")

/** The loudness (RMS of samples in -1..1) at which the voice bar is full: ordinary speech, close to the laptop. */
const FULL_RMS = 0.06

/** 0..1 for the voice bar. The square root lifts quiet speech so it still moves. */
export function levelOf(sumOfSquares: number, samples: number): number {
  if (samples <= 0) return 0
  return Math.sqrt(Math.min(1, Math.sqrt(sumOfSquares / samples) / FULL_RMS))
}
