"use client"

// docs/order — a chain of cards and its way back (the Orderchain page's seven stations, and any block's `chain`), drawn in HTML
// so the Arabic page runs right to left by itself.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import type { ChainData } from "./config"

/** A thin grey line with a small head at the end side: the same arrow as the flowcharts. */
function Arrow() {
  return (
    <div className="flex w-8 shrink-0 items-center self-center" aria-hidden>
      <div className="h-px grow bg-muted-foreground/50" />
      <div className="size-0 border-y-[4px] border-s-[5px] border-y-transparent border-s-muted-foreground/60" />
    </div>
  )
}

/** The stations as clickable cards in a row, and the feedback that runs from one of them back to an earlier one. */
export default function Chain({ data, lang, onPick, foot }: { data: ChainData; lang: Locale; onPick: (id: string) => void; foot?: React.ReactNode }) {
  const t = tr(lang === "ar")
  const { stations, feedback } = data
  // Cards of 17rem and arrows of 2rem: the loop runs from the middle of card `from` back to the middle of card `to`.
  const mid = (k: number) => 8.5 + 19 * k
  const start = mid(Math.min(feedback.from, feedback.to))
  const end = mid(Math.max(feedback.from, feedback.to))
  return (
    <div className="relative flex flex-col self-stretch">
      <div className="flex items-stretch">
        {stations.map((s, i) => {
          const face = (
            <>
              <span className="block font-docs-head text-2xl font-semibold tracking-[-0.01em]">{t(s.name)}</span>
              <span className="mt-2 block">{t(s.note)}</span>
              <span className="mt-auto flex flex-col gap-2.5 pt-6 text-muted-foreground">
                {s.points.map((p) => (
                  <span key={p.en}>{t(p)}</span>
                ))}
              </span>
            </>
          )
          return (
            <div key={s.id} className="flex items-stretch">
              {i > 0 && <Arrow />}
              <button type="button" onClick={() => onPick(s.page)} className="flex min-h-80 w-[17rem] shrink-0 cursor-pointer flex-col items-start justify-start rounded-2xl border border-foreground/15 p-6 text-start text-[15px] leading-snug">
                {face}
              </button>
            </div>
          )
        })}
      </div>
      {/* The way back: out of one card's foot, through the feedback card, up into another. */}
      <div className="relative" style={{ height: 168 }}>
        <div
          aria-hidden
          className="absolute rounded-b-2xl border-2 border-t-0 border-dashed border-foreground/50"
          style={{ top: 0, height: 116, insetInlineStart: `${start}rem`, width: `${end - start}rem` }}
        />
        <span aria-hidden className="absolute size-0 border-x-[7px] border-b-[10px] border-x-transparent border-b-foreground/70" style={{ top: 2, insetInlineStart: `calc(${mid(feedback.to)}rem - 6px)` }} />
        {/* Midway, on the page's own colour so the line stops at its edges. */}
        <div className="absolute flex flex-col justify-center gap-1 rounded-2xl border border-foreground/40 bg-muted px-6 text-[15px] leading-snug" style={{ top: 64, height: 100, insetInlineStart: `${(start + end) / 2 - 11}rem`, width: "22rem" }}>
          <span className="font-docs-head text-xl font-semibold tracking-[-0.01em]">{t(feedback.name)}</span>
          <span className="text-muted-foreground">{t(feedback.note)}</span>
        </div>
      </div>
      {/* The way on: at the foot of the page, flush with the last card's end. */}
      {foot && <nav className="absolute end-0 bottom-0 flex flex-col items-end gap-2 text-sm">{foot}</nav>}
    </div>
  )
}
