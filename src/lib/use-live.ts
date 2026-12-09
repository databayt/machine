"use client"

// useLive — a value that stays current without polling from the page. The page loads it once for the first paint,
// then holds a lease on a Rust producer (`watch(true)`, renewed every `renewMs`, a tiny call with no payload) while the
// window is visible; Rust recomputes on its own interval and emits `event` only when the value changed. Hidden or
// unmounted: `watch(false)`. Outside the Tauri app it only loads once.
import { isTauri } from "@tauri-apps/api/core"
import { useCallback, useEffect, useRef, useState } from "react"

import { onFresh } from "@/lib/fresh"
import { leaseKeeper } from "@/lib/live-lease"
import { useVisibleInterval } from "@/lib/use-visible-interval"

export type UseLive<T> = {
  /** The newest value; null until the first load answers (or when it failed). */
  value: T | null
  setValue: (v: T | null) => void
  /** True once a load or an event has answered (the value may still be null: the load failed). */
  loaded: boolean
  /** When the value last arrived (ms since the epoch). */
  at: number
  /** A clock for "3 min ago" text: ticks every `renewMs` while visible and when a value arrives. No Rust call. */
  now: number
  /** Loads again (call after an action). */
  reload: () => Promise<void>
}

export function useLive<T>(opts: {
  /** The Tauri event the producer emits, e.g. "jobs://live". */
  event: string
  /** The one-shot read: the first paint and every `reload()`. Null = failed. */
  load: () => Promise<T | null>
  /** Grants/renews (true) or ends (false) the producer's lease. */
  watch: (on: boolean) => Promise<unknown> | unknown
  /** Renewal period; the producer's interval. */
  renewMs: number
  enabled: boolean
}): UseLive<T> {
  const { event, renewMs, enabled } = opts
  const [state, setState] = useState<{ value: T | null; loaded: boolean; at: number }>(() => ({ value: null, loaded: false, at: Date.now() }))
  const setValue = useCallback((v: T | null) => setState({ value: v, loaded: true, at: Date.now() }), [])
  const [now, setNow] = useState(() => Date.now())
  useVisibleInterval(() => setNow(Date.now()), enabled ? renewMs : null)
  const ref = useRef(opts)
  ref.current = opts

  const reload = useCallback(async () => {
    setValue(await ref.current.load())
  }, [setValue])

  useEffect(() => {
    if (!enabled) return
    let alive = true
    // Listen before the first read, so a change in between is not lost.
    const off = isTauri() ? onFresh<T>(event, (p) => alive && setValue(p)) : () => {}
    void ref.current.load().then((v) => alive && setValue(v))
    if (!isTauri()) return () => (alive = false)
    const lease = leaseKeeper(
      {
        watch: (on) => ref.current.watch(on),
        setInterval: (fn, ms) => setInterval(fn, ms),
        clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
      },
      renewMs,
      !document.hidden,
    )
    const onVisibility = () => lease.visible(!document.hidden)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      alive = false
      document.removeEventListener("visibilitychange", onVisibility)
      lease.dispose()
      off()
    }
  }, [enabled, event, renewMs, setValue])

  return { ...state, now: Math.max(now, state.at), setValue, reload }
}
