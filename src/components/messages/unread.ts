"use client"

// The sidebar dot: unread mail across the connected mailboxes. Rust holds an IMAP IDLE connection per
// mailbox and emits `mail:new`; this listens and asks again at once. The slow fallback for a missed event is a
// Rust producer: while a subscriber is visible the page holds a lease on it (renewed every POLL_MS, no payload) and
// Rust reads the count on that interval and sends `unread://live` only when it changed. Started by the first
// component that asks. `refreshMail()` asks again now
// (the Messages page calls it after reading or sending); `onNewMail` lets the open list refresh too.
import { isTauri } from "@tauri-apps/api/core"
import { listen, type UnlistenFn } from "@tauri-apps/api/event"
import { useEffect, useState } from "react"

import { onFresh } from "@/lib/fresh"
import { leaseKeeper, type Lease } from "@/lib/live-lease"

import { NEW_MAIL_EVENT, POLL_MS } from "./config"
import { mailUnread, mailUnreadWatch } from "./actions"

const LIVE_EVENT = "unread://live"

let count = 0
let lease: Lease | null = null
let offLive: (() => void) | null = null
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

function publish(n: number): void {
  count = n
  for (const f of subs) f(n)
}

async function poll(): Promise<void> {
  publish(await mailUnread())
}

/** Asks the server again now. */
export function refreshMail(): void {
  void poll()
}

// The lease sleeps while the window is hidden and the count is asked once on return (the IDLE event covers the rest).
function startLease(): void {
  lease ??= leaseKeeper(
    { watch: mailUnreadWatch, setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>) },
    POLL_MS,
    !document.hidden,
  )
  offLive ??= onFresh<number>(LIVE_EVENT, publish)
}
function stopLease(): void {
  lease?.dispose()
  lease = null
  offLive?.()
  offLive = null
}
function onVisibility(): void {
  if (subs.size === 0) return
  lease?.visible(!document.hidden)
  if (!document.hidden) void poll()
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
      startLease()
    }
    return () => {
      subs.delete(setN)
      if (subs.size === 0 && watching) {
        watching = false
        document.removeEventListener("visibilitychange", onVisibility)
        stopLease()
      }
    }
  }, [enabled])
  return n
}
