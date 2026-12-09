// front — when to warm the 2B, pure (node --test src/components/front/warm.test.ts). A new home chat starts the 2B's server
// before the first message so a decision needs no start-up; it asks on open, then again on focus or a first keystroke, but
// never more than once per `WARM_EVERY_MS`. The clock is injected so tests need no waiting. Nothing here is visible.

/** The least time between two warm-ups. */
export const WARM_EVERY_MS = 30_000

/** Returns a function that calls `warm` unless it was called less than `every` ms ago. Never rejects: a failed warm-up counts as asked. */
export function makeWarmer(warm: () => Promise<boolean>, now: () => number = Date.now, every: number = WARM_EVERY_MS): () => void {
  let last: number | null = null
  return () => {
    const t = now()
    if (last !== null && t - last < every) return
    last = t
    void warm().catch(() => false)
  }
}
