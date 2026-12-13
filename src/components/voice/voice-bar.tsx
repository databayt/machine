"use client"

import { useEffect, useRef } from "react"

import { onLevel } from "./level"

/** Under this the room is quiet: the bar rests, grey. */
const QUIET = 0.15

/**
 * Claude Code's voice cursor: where the caret was, a bar one letter wide that rises and falls with the voice.
 * Gone when the recording stops.
 */
export function VoiceBar() {
  const slot = useRef<HTMLSpanElement>(null)
  const bar = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let smooth = 0
    return onLevel((level) => {
      const s = slot.current
      const b = bar.current
      if (!s || !b) return
      s.hidden = level === null
      smooth = level === null ? 0 : smooth * 0.4 + level * 0.6
      b.style.height = `${Math.max(12, smooth * 100)}%`
      b.style.opacity = smooth < QUIET ? "0.35" : "1"
    })
  }, [])
  // A long text scrolls inside the box: the bar stays in sight.
  useEffect(() => slot.current?.scrollIntoView({ block: "nearest" }))
  return (
    <span ref={slot} hidden aria-hidden className="relative mx-px inline-block h-[1.15em] w-[0.6em] align-text-bottom">
      <span ref={bar} className="absolute inset-x-0 bottom-0 rounded-[1px] bg-foreground transition-[height,opacity] duration-75 motion-reduce:!h-full motion-reduce:transition-none" />
    </span>
  )
}
