"use client"

// docs/cards — the plain pieces a page is made of: text straight on the page, cards that open a page, and a group
// (a heading above its row). Only the steps of a drawing (flow.tsx, order.tsx) and cards that open a page are outlined.
import { ClockIcon, SquareTerminalIcon } from "lucide-react"
import { useLayoutEffect, useRef } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { PAGES, type PageCard } from "./config"
import { useStrip } from "./strip"

/** Our chatbot's face, as on databayt.org (marketing's robot.png, redrawn so it takes the text's colour). */
function RobotIcon({ className }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 512 512" fill="currentColor" className={className} aria-hidden>
      <circle cx="256" cy="94" r="47" />
      <path d="M247 130h18v90h-18z" />
      <path fillRule="evenodd" d="M167 216h178a124 124 0 0 1 0 248H167a124 124 0 0 1 0-248zM158 296a44 44 0 1 0 0 88 44 44 0 0 0 0-88zm196 0a44 44 0 1 0 0 88 44 44 0 0 0 0-88z" />
    </svg>
  )
}

const MARKS = { chat: RobotIcon, clock: ClockIcon, terminal: SquareTerminalIcon }

/**
 * A section's text straight on the page: its paragraphs, list and rows under each other in one column. Only text taller than the strip
 * runs on into a further column, and the width is measured and set because CSS columns do not make their box wider.
 */
export function Prose({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const strip = useStrip()
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => {
      const avail = Math.max(160, (strip?.height() ?? 640) - 5 * 16)
      el.style.height = ""
      el.style.width = "19rem"
      if (el.scrollHeight <= avail) return
      el.style.height = `${avail}px`
      for (let n = 0, sw = el.scrollWidth; sw > el.clientWidth + 1 && n < 8; n++, sw = el.scrollWidth) el.style.width = `${Math.ceil(sw) + 1}px`
    }
    measure()
    return strip?.onResize(measure)
  }, [strip, children])
  return (
    <div ref={ref} className="shrink-0 text-sm leading-relaxed [column-fill:auto] [column-gap:2rem] [column-width:19rem] [&_li]:mb-2 [&_li]:break-inside-avoid [&>div]:mb-5 [&>div]:break-inside-avoid [&>p]:mb-3 [&>p]:break-inside-avoid">
      {children}
    </div>
  )
}

/** Pages as the Plugins page shows its cards (mark, name, one line), outlined, in one column. */
export function PageCards({ cards, lang, onPick }: { cards: PageCard[]; lang: Locale; onPick: (id: string) => void }) {
  const t = tr(lang === "ar")
  return (
    <div className="flex max-h-full w-96 shrink-0 flex-col gap-2.5 overflow-y-auto">
      {cards.map((c) => {
        const Icon = c.mark in MARKS ? MARKS[c.mark as keyof typeof MARKS] : null
        return (
          <button key={c.page} type="button" onClick={() => onPick(c.page)} className="flex min-w-0 shrink-0 cursor-pointer items-center gap-3 rounded-2xl border border-foreground/15 px-4 py-3 text-start">
            <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", !Icon && "dark:bg-white")}>
              {/* eslint-disable-next-line @next/next/no-img-element -- static export, no image optimizer */}
              {Icon ? <Icon className="size-7" strokeWidth={1.5} aria-hidden /> : <img src={c.mark} alt="" className="size-7 object-contain" />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate font-semibold">{t(PAGES.find((p) => p.id === c.page)!.title)}</span>
              <span className="text-sm leading-snug text-muted-foreground">{t(c.text)}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** A heading in plain text above a row of cards, aligned to the top. A block without a heading keeps the heading's room, unless it is to start at the `top`. */
export function Group({ head, top, children }: { head?: string; top?: boolean; children: React.ReactNode }) {
  return (
    <section className="flex h-full min-h-0 shrink-0 flex-col gap-3" aria-label={head}>
      {top ? null : head ? <h2 className="min-h-7 font-docs-head text-lg font-semibold tracking-[-0.01em]">{head}</h2> : <div aria-hidden className="min-h-7" />}
      <div className="flex min-h-0 flex-1 items-start gap-4">{children}</div>
    </section>
  )
}
