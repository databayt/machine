"use client"

import { useEffect, useRef, useState } from "react"

/** A letter is a base with the marks that belong to it: splitting on code points would tear a shadda off its letter. */
const CLUSTERS = /\P{M}\p{M}*|\p{M}+/gu
export const clustersOf = (s: string): string[] => s.match(CLUSTERS) ?? []

const REVEAL_MS_PER_CHAR = 26
/** A long line is whole by this time: it has to be read, not watched. */
const REVEAL_MAX_MS = 450
const FLIP_MS = 55

/**
 * The sorting motion: every letter starts as a random one and flips until its turn, first to last. It runs when
 * `chars` changes identity (memoise it) and when `run` changes; never under reduced motion.
 *
 * The first render is the real text: the noise is seeded in an effect, so `Math.random` never reaches the server's markup.
 * The noise is in the line's own script: Latin letters in an Arabic line would open a left-to-right run and move about.
 */
export function useScramble(chars: string[], charset: string, { run = 0, minMs = 0 }: { run?: number; minMs?: number } = {}): { shown: string[]; running: boolean } {
  const [revealed, setRevealed] = useState(chars.length)
  const noise = useRef<string[]>([])
  const [, repaint] = useState(0)

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setRevealed(chars.length)
      return
    }
    const pick = () => charset.charAt(Math.floor(Math.random() * charset.length))
    noise.current = chars.map((c) => (c === " " ? " " : pick()))
    setRevealed(0)

    const n = Math.max(1, chars.length)
    const perChar = Math.max(minMs / n, Math.min(REVEAL_MS_PER_CHAR, REVEAL_MAX_MS / n))
    const start = performance.now()
    let lastFlip = start
    let frame = 0
    const step = (now: number) => {
      const done = Math.max(0, Math.min(chars.length, Math.floor((now - start) / perChar)))
      setRevealed(done)
      if (done >= chars.length) return
      if (now - lastFlip >= FLIP_MS) {
        for (let i = done; i < chars.length; i += 1) noise.current[i] = chars[i] === " " ? " " : pick()
        lastFlip = now
        // `revealed` only changes every `perChar`: on its own it would hold the paint still between steps.
        repaint((x) => x + 1)
      }
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [chars, charset, run, minMs])

  return { shown: chars.map((c, i) => (i < revealed ? c : (noise.current[i] ?? c))), running: revealed < chars.length }
}
