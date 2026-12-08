"use client"

// docs/cards — the plain pieces a page is made of: a white card (the card token in dark mode), a paragraph card, a list that
// continues into columns, and a group (a plain heading above a row of cards). No border, shadow, ring or effect on any of them.
import { useLayoutEffect, useRef } from "react"

import { cn } from "@/lib/utils"

import { useStrip } from "./strip"

/** A white rounded card, as tall as its content and never taller than the strip (it scrolls inside when it must). */
export function Card({ className, children, ...rest }: React.ComponentProps<"div">) {
  return (
    <div {...rest} className={cn("max-h-full shrink-0 overflow-y-auto rounded-2xl bg-white p-4 text-sm leading-relaxed dark:bg-card", className)}>
      {children}
    </div>
  )
}

/** One paragraph, in a card about 21rem wide. */
export const Para = ({ children }: { children: React.ReactNode }) => <Card className="w-[21rem]">{children}</Card>

/**
 * A list in one card. Short it is one column; taller than the strip it runs into further columns to the side, and the width is
 * measured and set because CSS columns do not make their box wider.
 */
export function ListCard({ items }: { items: string[] }) {
  const ref = useRef<HTMLUListElement>(null)
  const strip = useStrip()
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => {
      const col = 19 * parseFloat(getComputedStyle(el).fontSize)
      const avail = Math.max(160, (strip?.height() ?? 640) - 9 * 16)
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
    <Card>
      <ul ref={ref} className="list-disc ps-5 [column-fill:auto] [column-gap:2rem] [column-width:19rem] [&>li]:mb-2 [&>li]:break-inside-avoid">
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </Card>
  )
}

/** A heading in plain text above a row of cards, aligned to the top. A block without a heading keeps the heading's room,
 * and every group starts under the full-screen button (pt-10). */
export function Group({ head, children }: { head?: string; children: React.ReactNode }) {
  return (
    <section className="flex h-full min-h-0 shrink-0 flex-col gap-3 pt-10" aria-label={head}>
      {head ? <h2 className="min-h-7 font-docs-head text-lg font-semibold tracking-[-0.01em]">{head}</h2> : <div aria-hidden className="min-h-7" />}
      <div className="flex min-h-0 flex-1 items-start gap-4">{children}</div>
    </section>
  )
}
