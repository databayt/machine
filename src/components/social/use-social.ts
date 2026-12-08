"use client"

// social — what the tabs share: kun's config, the drafts still waiting for an answer, and the waiting post being edited (so the
// Media tab can attach to it). One store for the whole app session (Radix unmounts a tab that is not open), held in memory only:
// nothing here is written to disk. The chat adds a pending ask through `addPendingDraft` when "Change with Kun" files one.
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

let state: State = { config: null, configError: null, pending: [] }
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
    .then((c) => set((s) => ({ ...s, config: { products: c.products ?? [], channels: c.channels ?? [] }, configError: null })))
    .catch((e: unknown) => {
      loading = null
      set((s) => ({ ...s, configError: e instanceof Error ? e.message : String(e) }))
    })
  return loading
}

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
