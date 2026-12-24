"use client"

// queue — the read of the queue. The last answer is kept in memory, so coming back does not blank the list while the
// CRM answers again (it can take 30 s); a newer read always replaces an older one still on its way.
import { useCallback, useEffect, useState } from "react"

import type { EmailQueue, EmailQueueRow } from "../sales/email-queue-types"
import { emailQueue } from "./actions"
import { patchRow } from "./pure"

let kept: EmailQueue | null = null

export function useQueue(inApp: boolean) {
  const [queue, setQueue] = useState<EmailQueue | null>(() => kept)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!inApp) return
    let live = true
    setBusy(true)
    emailQueue()
      .then((q) => {
        if (!live) return
        kept = q
        setQueue(q)
        setError(null)
      })
      .catch((e: unknown) => live && setError(String(e)))
      .finally(() => live && setBusy(false))
    return () => {
      live = false
    }
  }, [inApp, tick])

  const reload = useCallback(() => setTick((n) => n + 1), [])
  /** Show the script's new row at once, then read the order and counts again. */
  const patch = useCallback(
    (row: EmailQueueRow) => {
      setQueue((q) => (q ? (kept = { ...q, rows: patchRow(q.rows, row) }) : q))
      reload()
    },
    [reload],
  )
  return { queue, error, busy, reload, patch }
}
