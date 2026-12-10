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
  /** A value seen before (a cache): `loaded` is true from the first paint and the live read replaces it quietly. */
  initial?: T | null
}): UseLive<T> {
  const { event, renewMs, enabled } = opts
  // Each value is stamped with the event it answers: when the event changes (another department, another repo) the old
  // value is not shown for the new one.
  const [stored, setStored] = useState<{ value: T | null; loaded: boolean; at: number; event: string }>(() => ({ value: opts.initial ?? null, loaded: opts.initial != null, at: Date.now(), event }))
  const state = stored.event === event ? stored : { value: null, loaded: false, at: stored.at, event }
  const setValueFor = useCallback((v: T | null, ev: string) => setStored({ value: v, loaded: true, at: Date.now(), event: ev }), [])
  const setValue = useCallback((v: T | null) => setValueFor(v, ref.current.event), [setValueFor])
  const [now, setNow] = useState(() => Date.now())
  useVisibleInterval(() => setNow(Date.now()), enabled ? renewMs : null)
  const ref = useRef(opts)
  ref.current = opts

  const reload = useCallback(async () => {
    const { event: ev, load } = ref.current
    const v = await load()
    // Another department, repo or board was picked meanwhile: its own load answers for it; this one is old.
    if (ref.current.event === ev) setValueFor(v, ev)
  }, [setValueFor])

  useEffect(() => {
    if (!enabled) return
    let alive = true
    // Listen before the first read, so a change in between is not lost.
    const off = isTauri() ? onFresh<T>(event, (p) => alive && setValueFor(p, event)) : () => {}
    // The watch of THIS event: a later render may hold another department's closure, and the old lease must end under its own key.
    const watch = ref.current.watch
    void ref.current.load().then((v) => alive && setValueFor(v, event))
    if (!isTauri()) return () => (alive = false)
    const lease = leaseKeeper(
      {
        watch: (on) => watch(on),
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
  }, [enabled, event, renewMs, setValueFor])

  return { value: state.value, loaded: state.loaded, at: state.at, now: Math.max(now, state.at), setValue, reload }
}

/** A lease on a producer with no value of its own (its payload reaches the page through another `useLive` on the same
 *  event): `watch(true)` now and every `renewMs` while `enabled` and the window is visible, `watch(false)` when not. */
export function useLease(watch: (on: boolean) => Promise<unknown> | unknown, renewMs: number, enabled: boolean): void {
  const ref = useRef(watch)
  ref.current = watch
  useEffect(() => {
    if (!enabled || !isTauri()) return
    const w = ref.current
    const lease = leaseKeeper(
      { watch: (on) => w(on), setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>) },
      renewMs,
      !document.hidden,
    )
    const onVisibility = () => lease.visible(!document.hidden)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      lease.dispose()
    }
  }, [enabled, renewMs])
}
