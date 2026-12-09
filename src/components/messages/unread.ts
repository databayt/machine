"use client"

// The sidebar dot: unread mail across the connected mailboxes. Rust holds an IMAP IDLE connection per
// mailbox and emits `mail:new`; this listens and asks again at once. A slow poll (POLL_MS) is only the
// fallback for a missed event. Started by the first component that asks. `refreshMail()` asks again now
// (the Messages page calls it after reading or sending); `onNewMail` lets the open list refresh too.
import { isTauri } from "@tauri-apps/api/core"
import { listen, type UnlistenFn } from "@tauri-apps/api/event"
import { useEffect, useState } from "react"

import { NEW_MAIL_EVENT, POLL_MS } from "./config"
import { mailUnread } from "./actions"

let count = 0
let timer: ReturnType<typeof setInterval> | null = null
let watching = false
let unlisten: UnlistenFn | null = null
const newMail = new Set<(address: string) => void>()

function ensureListener(): void {
  if (unlisten || !isTauri()) return
  unlisten = () => {}
  void listen<{ address?: string }>(NEW_MAIL_EVENT, (e) => {
    void poll()
    for (const f of newMail) f(e.payload?.address ?? "")
  }).then((u) => {
    unlisten = u
  })
}

/** Calls `f` with the mailbox address when rust reports new mail. Returns the unsubscribe. */
export function onNewMail(f: (address: string) => void): () => void {
  newMail.add(f)
  ensureListener()
  return () => {
    newMail.delete(f)
  }
}
const subs = new Set<(n: number) => void>()

async function poll(): Promise<void> {
  count = await mailUnread()
  for (const f of subs) f(count)
}

/** Asks the server again now. */
export function refreshMail(): void {
  void poll()
}

// The slow poll sleeps while the window is hidden and asks once on return (the IDLE event covers the rest).
function startPolling(): void {
  if (!timer && !document.hidden) timer = setInterval(() => void poll(), POLL_MS)
}
function stopPolling(): void {
  if (timer) clearInterval(timer)
  timer = null
}
function onVisibility(): void {
  stopPolling()
  if (subs.size === 0 || document.hidden) return
  void poll()
  startPolling()
}

/** Unseen mail; 0 until the first poll (and outside the app). */
export function useMailUnread(enabled: boolean): number {
  const [n, setN] = useState(count)
  useEffect(() => {
    if (!enabled) return
    subs.add(setN)
    setN(count)
    ensureListener()
    if (!watching) {
      watching = true
      document.addEventListener("visibilitychange", onVisibility)
      if (!document.hidden) void poll()
      startPolling()
    }
    return () => {
      subs.delete(setN)
      if (subs.size === 0 && watching) {
        watching = false
        document.removeEventListener("visibilitychange", onVisibility)
        stopPolling()
      }
    }
  }, [enabled])
  return n
}
