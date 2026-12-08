"use client"

// docs/order — the body of the "Orderchain" page: its seven stations, drawn in HTML so the Arabic page runs right to left by itself.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { STATIONS } from "./order-pure"

const loop = { en: "learns new words and misroutes", ar: "يتعلم كلمات جديدة وأخطاء التوجيه" }

/** A thin grey line with a small head at the end side: the same arrow as the flowcharts. */
function Arrow() {
  return (
    <div className="flex w-8 shrink-0 items-center self-center" aria-hidden>
      <div className="h-px grow bg-muted-foreground/50" />
      <div className="size-0 border-y-[4px] border-s-[5px] border-y-transparent border-s-muted-foreground/60" />
    </div>
  )
}

/** The seven stations as clickable cards in a row, and one dashed line back from the ledger to the gate. */
export default function Chain({ lang, onStation }: { lang: Locale; onStation: (id: string) => void }) {
  const t = tr(lang === "ar")
  // Seven cards of 17rem and six arrows of 2rem: the loop runs from the middle of the last card back to the middle of the second.
  const mid = (k: number) => 8.5 + 19 * k
  return (
    <div className="flex flex-col">
      <div className="flex items-stretch">
        {STATIONS.map((s, i) => {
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
              <button type="button" onClick={() => onStation(`order-${s.id === "jibril" ? "gabriel" : s.id}`)} className="flex min-h-80 w-[17rem] shrink-0 cursor-pointer flex-col items-start justify-start rounded-2xl border border-foreground/15 p-6 text-start text-[15px] leading-snug">
                {face}
              </button>
            </div>
          )
        })}
      </div>
      <div className="relative mt-1 h-12" aria-hidden>
        <div className="absolute top-0 h-7 border-x border-b border-dashed border-muted-foreground/60" style={{ insetInlineStart: `${mid(1)}rem`, width: `${mid(6) - mid(1)}rem` }}>
          <span className="absolute -top-1 -start-[5px] size-0 border-x-[4.5px] border-b-[6px] border-x-transparent border-b-muted-foreground/70" />
        </div>
        <span className="absolute top-8 text-xs text-muted-foreground" style={{ insetInlineStart: `${mid(1)}rem` }}>
          {t(loop)}
        </span>
      </div>
    </div>
  )
}
