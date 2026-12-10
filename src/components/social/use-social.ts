"use client"

// social — what the tabs share: kun's config, the drafts still waiting for an answer, and the waiting post being edited (so the
// Media tab can attach to it). One store for the whole app session (Radix unmounts a tab that is not open), held in memory, except the config, which
// is also kept in localStorage (stale while revalidate) so the tabs open with it on the first paint. The chat adds a pending ask
// through `addPendingDraft` when "Change with Kun" files one.
import { isTauri } from "@tauri-apps/api/core"
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"

import { useInMachine } from "../shell/content"
import { socialConfig } from "./actions"
import { addPending, dropPending } from "./pure"
import type { PendingDraft, SocialConfig } from "./types"

/** A waiting post open for editing: the Media tab's click attaches to it. */

type State = {
  config: SocialConfig | null
  configError: string | null
  pending: PendingDraft[]
}

const CONFIG_KEY = "kun.social.config"
function cachedConfig(): SocialConfig | null {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(CONFIG_KEY) ?? "null") as SocialConfig | null
    return v && Array.isArray(v.products) && Array.isArray(v.channels) ? v : null
  } catch {
    return null
  }
}

let state: State = { config: cachedConfig(), configError: null, pending: [] }
const listeners = new Set<() => void>()
const set = (f: (s: State) => State) => {
  state = f(state)
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
const snapshot = () => state

/** A draft ask that has no answer yet: the queue shows it until it is answered. */
export const addPendingDraft = (p: PendingDraft) => set((x) => ({ ...x, pending: addPending(x.pending, p) }))
export const dropPendingDraft = (id: string) => set((x) => ({ ...x, pending: dropPending(x.pending, id) }))
/** The waiting post being edited takes media from the Media tab; `null` lets go (only when it is still this post's). */

let loading: Promise<void> | null = null
function loadConfig(): Promise<void> {
  loading ??= socialConfig()
    .then((c) => {
      const config = { products: c.products ?? [], channels: c.channels ?? [] }
      try {
        localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
      } catch {}
      set((s) => ({ ...s, config, configError: null }))
    })
    .catch((e: unknown) => {
      loading = null
      // A failed refresh leaves the config that is already shown; the error is for a screen that has nothing.
      set((s) => ({ ...s, configError: s.config ? null : e instanceof Error ? e.message : String(e) }))
    })
  return loading
}
// The read starts when this code loads (the gear lazy-loads it on the tab's first hover), not on the first render.
if (typeof window !== "undefined" && isTauri()) void loadConfig()

export function useSocial() {
  const inApp = useInMachine()
  const s = useSyncExternalStore(subscribe, snapshot, snapshot)
  useEffect(() => {
    if (inApp) void loadConfig()
  }, [inApp])
  const retryConfig = useCallback(() => {
    loading = null
    void loadConfig()
  }, [])
  return { inApp, ...s, retryConfig, addPending: addPendingDraft, dropPending: dropPendingDraft }
}

export type Social = ReturnType<typeof useSocial>

/** Loads something from kun on mount and whenever `key` changes, and again on `reload`; a failure is the reason in words, never a blank. */
export function useLoad<T>(load: () => Promise<T>, empty: T, enabled: boolean, key = "") {
  const [data, setData] = useState<T>(empty)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const latest = useRef(load)
  latest.current = load
  const reload = useCallback(async () => {
    try {
      setData(await latest.current())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoaded(true)
    }
  }, [])
  useEffect(() => {
    if (enabled) void reload()
  }, [enabled, key, reload])
  return { data, error, loaded, reload }
}
