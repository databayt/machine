"use client"

// social — the Queue's data: the drafts and the variants as one list, read now and then, with one change at a time applied
// to it before kun answers (and put back with kun's sentence when it refuses). The list is never replaced while a person is
// dragging or editing: a read that arrives then waits for them to let go.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { useVisibleInterval } from "@/lib/use-visible-interval"

import { socialDrafts, socialQueue, socialQueueOp } from "./actions"
import { applyMoves, mergeQueue, sortItems } from "./queue-pure"
import { errorText } from "./pure"
import type { AnsweredDraft, QueueItem, QueueMove, QueueOp, QueuedVariant } from "./types"

const POLL_MS = 15_000

export function useQueue(enabled: boolean) {
  const [drafts, setDrafts] = useState<AnsweredDraft[]>([])
  const [variants, setVariants] = useState<QueuedVariant[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [moves, setMoves] = useState<QueueMove[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const holds = useRef(0)
  const stale = useRef(false)

  /** Reads both lists. `force` ignores a hold (after our own change). A hold keeps the read for later. */
  const load = useCallback(async (force = false) => {
    if (!force && holds.current > 0) {
      stale.current = true
      return
    }
    try {
      const [d, v] = await Promise.all([socialDrafts(), socialQueue()])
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
    } finally {
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    if (enabled) void load(true)
  }, [enabled, load])
  useVisibleInterval(() => void load(), enabled ? POLL_MS : null)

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
