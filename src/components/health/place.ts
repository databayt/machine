"use client"

// health — what the page tells Rust so an update can install by itself (health/place.rs): where the person is, and
// whether a restart now would lose something on the screen. Each change is pushed; Rust never asks.
import { useEffect } from "react"
import { invoke, isTauri } from "@tauri-apps/api/core"

const holders = new Set<symbol>()
let page: string | null = null
/** The open chat's own address: a new chat has none in the address bar. */
let chat: string | null = null
let sent = ""

function push() {
  if (!isTauri()) return
  const now = { url: chat ?? page, held: holders.size > 0 }
  const key = JSON.stringify(now)
  if (key === sent) return
  sent = key
  // A push that failed is sent again with the next change.
  invoke("plugin:health|update_page", now).catch(() => (sent = ""))
}

export function setPage(url: string): void {
  page = url
  push()
}

/** Holds a silent update off until the returned function is called. */
export function holdUpdate(): () => void {
  const me = Symbol("hold")
  holders.add(me)
  push()
  return () => {
    holders.delete(me)
    push()
  }
}

/** Holds a silent update off while `on` (a call, a voice talk, an unsent message), at most `maxMs` when given. */
export function useHoldUpdate(on: boolean, maxMs?: number): void {
  useEffect(() => {
    if (!on) return
    const release = holdUpdate()
    const id = maxMs === undefined ? undefined : setTimeout(release, maxMs)
    return () => {
      clearTimeout(id)
      release()
    }
  }, [on, maxMs])
}

/** The open chat's address while it can be drawn again after a restart. */
export function useChatAddress(url: string | null): void {
  useEffect(() => {
    chat = url
    push()
    return () => {
      chat = null
      push()
    }
  }, [url])
}

/** The page the last silent update closed; answered once. */
export async function updateBack(): Promise<string | null> {
  if (!isTauri()) return null
  return invoke<string | null>("plugin:health|update_back")
}
