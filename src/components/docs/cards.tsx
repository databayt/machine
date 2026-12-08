"use client"

// docs/cards — the plain pieces a page is made of: text straight on the page, a list that continues into columns, and a group
// (a heading above its row). An outlined card is kept for the steps of a drawing and for a sample.
import { useLayoutEffect, useRef } from "react"

import { cn } from "@/lib/utils"

import { useStrip } from "./strip"

/** An outlined rounded card, as tall as its content and never taller than the strip (it scrolls inside when it must). */
export function Card({ className, children, ...rest }: React.ComponentProps<"div">) {
  return (
    <div {...rest} className={cn("max-h-full shrink-0 overflow-y-auto rounded-2xl border border-foreground/15 p-4 text-sm leading-relaxed", className)}>
      {children}
    </div>
  )
}

/** Text straight on the page: what everything is unless it is a step of a drawing. The end padding keeps neighbours apart. */
export function Plain({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("max-h-full shrink-0 overflow-y-auto pe-4 text-sm leading-relaxed", className)}>{children}</div>
}

/** One paragraph, a reading column wide. */
export const Para = ({ children }: { children: React.ReactNode }) => <Plain className="w-80">{children}</Plain>

/**
 * A list. Short it is one column; taller than the strip it runs into further columns to the side, and the width is
 * measured and set because CSS columns do not make their box wider.
 */
export function List({ items }: { items: string[] }) {
  const ref = useRef<HTMLUListElement>(null)
  const strip = useStrip()
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => {
      const col = 19 * parseFloat(getComputedStyle(el).fontSize)
      const avail = Math.max(160, (strip?.height() ?? 640) - 7 * 16)
      el.style.height = ""
      el.style.width = `${col}px`
      if (el.scrollHeight <= avail) return
      el.style.height = `${avail}px`
      for (let n = 0, sw = el.scrollWidth; sw > el.clientWidth + 1 && n < 8; n++, sw = el.scrollWidth) el.style.width = `${Math.ceil(sw) + 1}px`
    }
    measure()
    return strip?.onResize(measure)
  }, [strip, items])
  return (
    <Plain>
      <ul ref={ref} className="list-disc ps-5 [column-fill:auto] [column-gap:2rem] [column-width:19rem] [&>li]:mb-2 [&>li]:break-inside-avoid">
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </Plain>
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
