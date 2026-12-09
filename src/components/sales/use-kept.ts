"use client"

// sales — a read that stays current without the page polling: it loads once, then Rust reads it again every minute while
// this window holds the lease and sends the value only when it changed. A read that rejects keeps the last good value and
// says why (`error`); the next value that arrives clears it. `update` changes the value in place (an optimistic edit).
import { useCallback, useEffect, useRef, useState } from "react"

import { useLive } from "@/lib/use-live"

import { errorText } from "./show"

export const SALES_LIVE_MS = 60_000

export function useKept<T>(o: {
  /** The Tauri event the producer emits, e.g. "sales-funding://live". */
  event: string
  /** The read the screen made on its page timer; it rejects with the reason. */
  read: () => Promise<T>
  /** Grants/renews (true) or ends (false) the producer's lease. */
  watch: (on: boolean) => Promise<unknown> | unknown
  enabled: boolean
}) {
  const [error, setError] = useState<string | null>(null)
  const last = useRef<T | null>(null)
  const read = useRef(o.read)
  read.current = o.read
  const live = useLive<T>({
    event: o.event,
    load: async () => {
      try {
        const v = await read.current()
        setError(null)
        return v
      } catch (e) {
        setError(errorText(e))
        return last.current
      }
    },
    watch: o.watch,
    renewMs: SALES_LIVE_MS,
    enabled: o.enabled,
  })
  last.current = live.value
  // A value that arrives (or another board) ends the old complaint.
  const { value, setValue } = live
  useEffect(() => setError(null), [value, o.event])
  const update = useCallback((f: (v: T | null) => T | null) => setValue(f(last.current)), [setValue])
  return { value, error, now: live.now, reload: live.reload, update }
}
