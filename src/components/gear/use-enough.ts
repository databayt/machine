"use client"

// gear — the clock behind "enough": feeds the pure reducer in ./enough.ts from the panel and asks Rust whether the
// request composed from the choices has what it needs. With no `onAutoStart` nothing here runs: no process, no timer.
// Costs: `fill` starts a node process, so it runs once per composition that settled for 300 ms AFTER a touch (never per
// keystroke, never for remembered choices); the timer runs only while a ring is on the screen.
import { useCallback, useEffect, useReducer, useRef, useState } from "react"

import type { Locale } from "@/components/local/config"
import type { IntentQuestions } from "../intent/types"
import { intentQuestions } from "../intent/actions"
import { fill } from "../pack/actions"
import type { StationFocus } from "../pack/types"
import { loadSettings } from "../settings/actions"
import { autoStarts } from "../settings/pure"
import {
  type EnoughEnv,
  type EnoughEvent,
  type EnoughState,
  type HoldReason,
  type Level,
  POINTER_HOLD_MS,
  compKey,
  initialEnough,
  levelOf,
  progressOf,
  step,
  touchedSlots,
} from "./enough"
import type { Composed } from "./pure"

/** How long a composition must stay as it is before it is looked at. */
const SETTLE_MS = 300
/** How often the ring is redrawn; once a second under prefers-reduced-motion. */
const TICK_MS = 200
const TICK_REDUCED_MS = 1000

/** What a fill of the composed formula needs from the chat: its slots (the chat's own over the panel's) and its focus. */
export type FillInput = (formula: string, set: Record<string, string>) => { set: Record<string, string>; focus: Partial<StationFocus> | null }

export interface EnoughOptions {
  /** The request has enough and its time passed. Absent: the hook does nothing at all. */
  onAutoStart?: () => void
  fillInput?: FillInput
  dept: string
  repo: string
  /** The sub and block: a change of either clears the clock. */
  sub: string
  block: string
  lang: Locale
  busy: boolean
  open: boolean
  /** Something outside the panel asks it to wait (text in the chat box): the clock holds while it is true. */
  hold?: boolean
  /** What the choices compose now. */
  composed: Composed | null
}

/** What the composer and the chat read. */
export interface GearEnough {
  level: Level
  /** The ring, 0..1; null when there is none. */
  progress: number | null
  /** The keys the person touched in this opening of the panel (picks and fields, not slot ids). */
  touched: string[]
  /** The formula slots those touches moved: what `questions` was told. A kind's defaults that moved with it count. */
  touchedSlots: string[]
  /** The questions the chat would ask for this composition; null until asked (and when it cannot say). */
  questions: IntentQuestions | null
  /** Stops the ring until the next touch (Esc). */
  stop: () => void
  /** Clears the clock (a request started by hand). Closing the panel and a change of department, repo, sub or block do it already. */
  reset: () => void
}

/** What the panel hands to its root and to its fields. */
export interface PanelHolds {
  ref: (el: HTMLElement | null) => void | (() => void)
  onPointerMove: () => void
  onPointerLeave: () => void
  onFocus: (e: React.FocusEvent<HTMLElement>) => void
  onBlur: (e: React.FocusEvent<HTMLElement>) => void
}

/** The hook's whole surface: what `useGear` keeps for itself, and what it hands the panels and the chat. */
export interface EnoughKit {
  enough: GearEnough
  /** The person touched a choice (`changed`: the choices are not what they were, so a new composition is coming). */
  touch: (key: string, changed: boolean) => void
  /** A composition came back from the station (every time, also the same one again). */
  composed: (c: Composed | null) => void
  /** Whether the ring is on the screen now. */
  ringing: boolean
  panel: PanelHolds
}

const FIELD = "input, textarea, select, [contenteditable='true'], [contenteditable='']"

const off: PanelHolds = { ref: () => {}, onPointerMove: () => {}, onPointerLeave: () => {}, onFocus: () => {}, onBlur: () => {} }

export function useEnough(o: EnoughOptions): EnoughKit {
  const { dept, repo, sub, block, lang, busy, open, composed, onAutoStart } = o
  const outside = !!o.hold
  const enabled = !!onAutoStart
  const [auto, setAuto] = useState(false)
  const env: EnoughEnv = { autoStart: auto, busy, open }
  const envRef = useRef(env)
  envRef.current = env
  const [state, raw] = useReducer((s: EnoughState, a: { e: EnoughEvent; env: EnoughEnv; now: number }) => step(s, a.e, a.env, a.now), initialEnough)
  const dispatch = useCallback((e: EnoughEvent) => raw({ e, env: envRef.current, now: Date.now() }), [])
  const [now, setNow] = useState(0)
  const [questions, setQuestions] = useState<{ comp: string; q: IntentQuestions | null } | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  const composedRef = useRef(composed)
  composedRef.current = composed
  const onAutoStartRef = useRef(onAutoStart)
  onAutoStartRef.current = onAutoStart
  const fillInputRef = useRef(o.fillInput)
  fillInputRef.current = o.fillInput
  /** The slots as they were at the first touch of this opening. */
  const baseline = useRef<Record<string, string> | null>(null)

  // Settings are read when the panel opens: the Control room card may have changed them since.
  useEffect(() => {
    if (!enabled || !open) return
    let live = true
    void loadSettings()
      .then((s) => live && setAuto(s ? autoStarts(s) : false))
      .catch(() => live && setAuto(false))
    return () => {
      live = false
    }
  }, [enabled, open])

  // The environment changed (a run ended, the setting came in): look again.
  useEffect(() => {
    if (enabled) dispatch({ t: "tick" })
  }, [enabled, auto, busy, open, dispatch])

  useEffect(() => {
    if (enabled) dispatch({ t: "hold", reason: "outside", on: outside })
  }, [enabled, outside, dispatch])

  // Closing the panel, or another department, repo, sub or block, clears the clock.
  useEffect(() => {
    if (!enabled) return
    baseline.current = null
    dispatch({ t: "reset" })
  }, [enabled, open, dept, repo, sub, block, dispatch])

  const touch = useCallback(
    (key: string, changed: boolean) => {
      if (!enabled) return
      baseline.current ??= { ...(composedRef.current?.set ?? {}) }
      dispatch({ t: "touch", key, changed })
    },
    [enabled, dispatch],
  )
  const composedIn = useCallback(
    (c: Composed | null) => {
      if (enabled) dispatch({ t: "composed", comp: compKey(c) })
    },
    [enabled, dispatch],
  )

  // Asks Rust once per composition that settled after a touch: the station's `missing`, then the questions.
  const comp = state.comp
  const touchedAny = state.touched.length > 0
  const pending = state.pending
  useEffect(() => {
    const c = composedRef.current
    // Not while a touch's own composition is still on its way: that would look at the choices as they were.
    if (!enabled || !auto || !open || !touchedAny || pending || !comp || !c?.formula || compKey(c) !== comp) return
    let live = true
    const timer = setTimeout(() => {
      void (async () => {
        let ready = false
        let q: IntentQuestions | null = null
        try {
          const mine = fillInputRef.current?.(c.formula!, c.set) ?? { set: c.set, focus: null }
          const filled = await fill(dept, c.formula!, repo || null, mine.set, mine.focus)
          if (!live) return
          const { new: _new, ...slots } = mine.set
          q = await intentQuestions({
            department: dept,
            formula: c.formula!,
            repo: repo || null,
            set: slots,
            missing: filled.missing,
            touched: touchedSlots(stateRef.current.touched, baseline.current ?? {}, c.set),
            lang,
          })
          ready = q?.ready === true
        } catch {
          // The station is unavailable: it cannot say, so nothing starts by itself.
        }
        if (!live) return
        setQuestions({ comp, q })
        dispatch({ t: "answer", comp, ready, questions: q?.questions.length ?? 0 })
      })()
    }, SETTLE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [enabled, auto, open, touchedAny, pending, comp, dept, repo, lang, dispatch])

  // It fired: the chat starts the request, once.
  const fired = useRef(0)
  useEffect(() => {
    if (state.fires > fired.current) onAutoStartRef.current?.()
    fired.current = state.fires
  }, [state.fires])

  // The ring's clock: only while a ring is on the screen.
  const ring = state.since !== null
  const reduced = useRef(false)
  useEffect(() => {
    if (!ring) return
    reduced.current = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
    setNow(Date.now())
    const timer = setInterval(() => {
      setNow(Date.now())
      dispatch({ t: "tick" })
    }, reduced.current ? TICK_REDUCED_MS : TICK_MS)
    return () => clearInterval(timer)
  }, [ring, dispatch])

  // A hidden window holds the clock (and the timer above keeps no ring to run).
  useEffect(() => {
    if (!enabled) return
    const sync = () => dispatch({ t: "hold", reason: "hidden", on: document.hidden })
    sync()
    document.addEventListener("visibilitychange", sync)
    return () => document.removeEventListener("visibilitychange", sync)
  }, [enabled, dispatch])

  const hold = useCallback((reason: HoldReason, on: boolean) => dispatch({ t: "hold", reason, on }), [dispatch])
  const pointerTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const releasePointer = useCallback(() => {
    if (pointerTimer.current) clearTimeout(pointerTimer.current)
    pointerTimer.current = null
    hold("pointer", false)
  }, [hold])
  useEffect(
    () => () => {
      if (pointerTimer.current) clearTimeout(pointerTimer.current)
    },
    [],
  )
  const panel = useRef<PanelHolds | null>(null)
  panel.current ??= {
    // A list open in the panel (a select's popover) shows as `aria-expanded` on its trigger.
    ref: (el) => {
      if (!el) return
      const look = () => hold("list", el.querySelector("[aria-haspopup][aria-expanded='true']") !== null)
      const mo = new MutationObserver(look)
      mo.observe(el, { subtree: true, attributes: true, attributeFilter: ["aria-expanded"] })
      return () => {
        mo.disconnect()
        hold("list", false)
      }
    },
    // The pointer holds only while it moves over the panel (see POINTER_HOLD_MS).
    onPointerMove: () => {
      hold("pointer", true)
      if (pointerTimer.current) clearTimeout(pointerTimer.current)
      pointerTimer.current = setTimeout(releasePointer, POINTER_HOLD_MS)
    },
    onPointerLeave: releasePointer,
    onFocus: (e) => e.target instanceof Element && e.target.matches(FIELD) && hold("field", true),
    onBlur: (e) => {
      const next = e.relatedTarget
      if (!(next instanceof Element && next.matches(FIELD) && e.currentTarget.contains(next))) hold("field", false)
    },
  }

  const stop = useCallback(() => dispatch({ t: "stop" }), [dispatch])
  const reset = useCallback(() => {
    baseline.current = null
    dispatch({ t: "reset" })
  }, [dispatch])
  const level = levelOf(state)
  const live = enabled && questions?.comp === state.comp ? questions.q : null
  return {
    enough: {
      level,
      progress: progressOf(state, now, reduced.current),
      touched: state.touched,
      touchedSlots: touchedSlots(state.touched, baseline.current ?? {}, composed?.set ?? {}),
      questions: live,
      stop,
      reset,
    },
    touch,
    composed: composedIn,
    ringing: ring,
    panel: enabled ? panel.current : off,
  }
}
