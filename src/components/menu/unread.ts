"use client"

// The unread inbox count (CEO notes, nudges, jobs): the network plugin emits `network:unread` after each
// heartbeat, and `messages` (reading the inbox) emits 0. One listener for the whole app, started by the
// first component that asks; every subscriber gets the latest value, also after a page change.
import { useEffect, useState } from "react"

let count = 0
let started = false
const subs = new Set<(n: number) => void>()

function start(): void {
  if (started) return
  started = true
  import("@tauri-apps/api/event")
    .then((m) =>
      m.listen<{ count: number }>("network:unread", (e) => {
        count = e.payload?.count ?? 0
        for (const f of subs) f(count)
      }),
    )
    .catch(() => {
      started = false
    })
}

/** The latest unread count; 0 until the first heartbeat (and outside the app). */
export function useUnread(enabled: boolean): number {
  const [n, setN] = useState(count)
  useEffect(() => {
    if (!enabled) return
    start()
    subs.add(setN)
    setN(count)
    return () => {
      subs.delete(setN)
    }
  }, [enabled])
  return n
}
