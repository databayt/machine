"use client"

// social — the Queue's data: the drafts and the variants as one list, read once and then kept current (Rust reads both every
// 15 s while this window holds the lease and sends them when they changed), with one change at a time applied to it before kun
// answers (and put back with kun's sentence when it refuses). The list is never replaced while a person is dragging or
// editing: a value that arrives then waits for them to let go.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { useLive } from "@/lib/use-live"

import { socialQueueOp, socialQueueWatch, type QueueLive } from "./actions"
import { cachedQueue, fetchQueue, storeQueue } from "./queue-cache"
import { applyMoves, mergeQueue, sortItems } from "./queue-pure"
import { errorText } from "./pure"
import type { AnsweredDraft, QueueItem, QueueMove, QueueOp, QueuedVariant } from "./types"

const POLL_MS = 15_000

/** What the two reads answer, as `social-queue://live` carries it. */
const split = (v: QueueLive): [AnsweredDraft[], QueuedVariant[]] => [v.drafts.drafts ?? [], v.queue.variants ?? []]

export function useQueue(enabled: boolean) {
  // The last answer (this session's, or the one the last session stored) shows at once; the live read replaces it quietly.
  const [cached] = useState(cachedQueue)
  const [drafts, setDrafts] = useState<AnsweredDraft[]>(cached?.drafts ?? [])
  const [variants, setVariants] = useState<QueuedVariant[]>(cached?.variants ?? [])
  const [error, setError] = useState<string | null>(null)
  const [moves, setMoves] = useState<QueueMove[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const holds = useRef(0)
  const stale = useRef(false)

  /** Reads both lists now. `force` ignores a hold (after our own change). A hold keeps the read for later. */
  const load = useCallback(async (force = false) => {
    if (!force && holds.current > 0) {
      stale.current = true
      return
    }
    try {
      const { drafts: d, variants: v } = await fetchQueue()
      if (!force && holds.current > 0) {
        stale.current = true
        return
      }
      stale.current = false
      setDrafts(d)
      setVariants(v)
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }, [])

  // The first read, and every later one Rust sends. A failed first read says why and leaves the lists empty.
  const live = useLive<QueueLive>({
    event: "social-queue://live",
    load: async () => {
      try {
        const { drafts, variants } = await fetchQueue()
        setError(null)
        return { drafts: { drafts }, queue: { variants } }
      } catch (e) {
        setError(errorText(e))
        return null
      }
    },
    watch: socialQueueWatch,
    renewMs: POLL_MS,
    enabled,
    initial: cached ? { drafts: { drafts: cached.drafts }, queue: { variants: cached.variants } } : null,
  })
  const { value: arrived, loaded } = live
  useEffect(() => {
    if (!arrived) return
    if (holds.current > 0) {
      stale.current = true
      return
    }
    const [d, v] = split(arrived)
    storeQueue({ drafts: d, variants: v })
    stale.current = false
    setDrafts(d)
    setVariants(v)
    setError(null)
  }, [arrived])

  /** Holds the list as it is (a drag, an edit). Returns the release; the last release reads again when something arrived meanwhile. */
  const hold = useCallback(() => {
    holds.current += 1
    let done = false
    return () => {
      if (done) return
      done = true
      holds.current -= 1
      if (holds.current === 0 && stale.current) void load()
    }
  }, [load])

  const items: QueueItem[] = useMemo(() => (moves.length ? sortItems(applyMoves(mergeQueue(drafts, variants), moves)) : mergeQueue(drafts, variants)), [drafts, variants, moves])

  /** The drag's change of times: shown at once, then asked of kun; kun's refusal puts the old times back and says why. */
  const move = useCallback(
    async (m: QueueMove[]) => {
      if (!m.length) return true
      const release = hold()
      setNotice(null)
      setMoves(m)
      try {
        await socialQueueOp({ op: "move", items: m })
        await load(true)
        return true
      } catch (e) {
        setNotice(errorText(e))
        return false
      } finally {
        setMoves([])
        release()
      }
    },
    [hold, load],
  )

  /** Any other change (edit, unschedule, remove): asked of kun, then the list is read again. Rejects with kun's sentence. */
  const run = useCallback(
    async (op: QueueOp) => {
      const r = await socialQueueOp(op)
      await load(true)
      return r
    },
    [load],
  )

  return { items, loaded, error, notice, clearNotice: () => setNotice(null), hold, move, run, reload: () => load(true) }
}
