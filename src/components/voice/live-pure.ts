// voice — the pure part of the live draft: which samples a rolling partial sends. No React, no IPC
// (node --test src/components/voice/live-pure.test.ts).

/** A partial sends at most this much of the end of the recording. */
export const PARTIAL_SECONDS = 20
/** A partial is attempted this often while recording (ms). */
export const PARTIAL_EVERY_MS = 1500
/** Less than this much audio is not worth a partial (seconds). */
export const PARTIAL_MIN_SECONDS = 0.8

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

/** Seconds of audio in the chunks. */
export function secondsOf(chunks: readonly Float32Array[], sampleRate: number): number {
  let total = 0
  for (const c of chunks) total += c.length
  return sampleRate > 0 ? total / sampleRate : 0
}

/** The draft to show for a partial answer: trimmed; null for an empty one (the last draft stays). */
export const draftOf = (text: string | null | undefined): string | null => (text && text.trim() ? text.trim() : null)
