"use client"

// The sidebar dot: unread mail across the connected mailboxes. One poll for the whole app (every ~2
// minutes, one cheap STATUS per mailbox), started by the first component that asks. `refreshMail()`
// asks again now (the Messages page calls it after reading or sending).
import { useEffect, useState } from "react"

import { POLL_MS } from "./config"
import { mailUnread } from "./actions"

let count = 0
let timer: ReturnType<typeof setInterval> | null = null
const subs = new Set<(n: number) => void>()

async function poll(): Promise<void> {
  count = await mailUnread()
  for (const f of subs) f(count)
}

/** Asks the server again now. */
export function refreshMail(): void {
  void poll()
}

/** Unseen mail; 0 until the first poll (and outside the app). */
export function useMailUnread(enabled: boolean): number {
  const [n, setN] = useState(count)
  useEffect(() => {
    if (!enabled) return
    subs.add(setN)
    setN(count)
    if (!timer) {
      void poll()
      timer = setInterval(() => void poll(), POLL_MS)
    }
    return () => {
      subs.delete(setN)
      if (subs.size === 0 && timer) {
        clearInterval(timer)
        timer = null
      }
    }
  }, [enabled])
  return n
}
