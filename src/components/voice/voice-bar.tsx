"use client"

import { useEffect, useRef } from "react"

import { onLevel } from "./level"

/** Claude Code's two: light purple where the bar starts, its orange when full. */
const LOW = "#b1b9f9"
const FULL = "#d77757"

/**
 * Claude Code's voice cursor: where the caret was, a bar one letter wide that rises and falls with the voice,
 * purple when low and orange as it fills. Gone when the recording stops.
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
      b.style.backgroundColor = `color-mix(in oklab, ${FULL} ${Math.round(smooth * 100)}%, ${LOW})`
    })
  }, [])
  // A long text scrolls inside the box: the bar stays in sight.
  useEffect(() => slot.current?.scrollIntoView({ block: "nearest" }))
  return (
    <span ref={slot} hidden aria-hidden className="relative mx-px inline-block h-[1.15em] w-[0.6em] align-text-bottom">
      <span ref={bar} className="absolute inset-x-0 bottom-0 rounded-[1px] transition-[height,background-color] duration-75 motion-reduce:!h-full motion-reduce:transition-none" />
    </span>
  )
}
