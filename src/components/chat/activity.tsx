"use client"

import { useEffect, useRef, useState } from "react"

import { useVisibleInterval } from "@/lib/use-visible-interval"
import { cn } from "@/lib/utils"
import { GLYPH_FRAME_MS, SHIMMER_CYCLE_MS, SHIMMER_STEP_MS, glyphFrame, statusDetail, turnWord } from "./activity-pure"
import { copy, tr, words } from "./config"

/** The agent's thinking mark: three dots that tumble (globals.css `.machine-dots`), in the line's colour. */
export function Dots({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("machine-dots", className)}>
      <i />
      <i />
      <i />
    </span>
  )
}

/** True while the person asked the system for less motion. */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)")
    setReduced(q.matches)
    const on = () => setReduced(q.matches)
    q.addEventListener("change", on)
    return () => q.removeEventListener("change", on)
  }, [])
  return reduced
}

/** Claude Code's spinner glyph: · ✢ ✳ ✶ ✻ ✽ and back, one frame per `GLYPH_FRAME_MS`, a still ✻ under reduced motion. */
export function ClaudeGlyph({ className }: { className?: string }) {
  const reduced = useReducedMotion()
  const [frame, setFrame] = useState(4)
  useVisibleInterval(() => setFrame((n) => n + 1), reduced ? null : GLYPH_FRAME_MS)
  return (
    <span aria-hidden dir="ltr" className={cn("inline-block w-[1.1em] shrink-0 text-center text-claude", className)}>
      {reduced ? "✻" : glyphFrame(frame)}
    </span>
  )
}

/**
 * Claude Code's status line under a running turn: `✻ Weighing it up… (12s · ↓ 1.4k tokens · esc to interrupt)`.
 * The glyph cycles in terracotta, the verb is fixed for the turn in plain terracotta (no effect), the seconds tick, Esc interrupts.
 * `tokens` is the run's output so far; without it that part is left out.
 */
export function ClaudeStatus({ isAr, seed, tokens = null, onStop }: { isAr: boolean; seed: string; tokens?: number | null; onStop?: () => void }) {
  const t = tr(isAr)
  const [seconds, setSeconds] = useState(0)
  const [start] = useState(() => Date.now())
  useVisibleInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000)
  // Esc interrupts, unless something else (a menu, a chip) already took the key.
  const stopRef = useRef(onStop)
  stopRef.current = onStop
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) stopRef.current?.()
    }
    window.addEventListener("keydown", on)
    return () => window.removeEventListener("keydown", on)
  }, [])
  const word = turnWord(isAr ? words.ar : words.en, seed)

  return (
    <div role="status" className="flex min-w-0 items-baseline gap-2.5 text-[17px] leading-7 md:text-base">
      <ClaudeGlyph className="text-[1.15em]" />
      <span className="sr-only">{t(copy.working)}</span>
      <span aria-hidden className="min-w-0 truncate">
        <span className="text-claude">{word}</span>
        <span className="tabular-nums text-muted-foreground">
          {" ("}
          {statusDetail(seconds, tokens, isAr, t(copy.interrupt))}
          {")"}
        </span>
      </span>
    </div>
  )
}
