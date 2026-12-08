"use client"

import { useMemo } from "react"

import { clustersOf, useScramble } from "@/lib/use-scramble"

// Narrow letters only: a tab is a short word, and wide noise would run into the next one.
const LATIN = "abcdeghknopqrsuvxyz"
const ARABIC = "ابتثجحخدذرزعغفقكلمنهوي"
/** Long enough to see on a four-letter word. */
const MIN_MS = 320

/** A tab's word with the Issues headline's sorting motion: it plays when the word appears and each time `run` changes (hover, pick). The real word keeps the width, so the row never moves. */
export function TabLabel({ text, isAr, run }: { text: string; isAr: boolean; run: number }): React.JSX.Element {
  const chars = useMemo(() => clustersOf(text), [text])
  const { shown, running } = useScramble(chars, isAr ? ARABIC : LATIN, { run, minMs: MIN_MS })
  return (
    <span className="relative">
      <span className={running ? "opacity-0" : undefined}>{text}</span>
      {/* Not a pointer target: removed from under the pointer, it would count as a new hover and play again. */}
      {running ? (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 start-0 whitespace-nowrap">
          {shown.join("")}
        </span>
      ) : null}
    </span>
  )
}
