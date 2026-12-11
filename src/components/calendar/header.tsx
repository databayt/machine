"use client"

// calendar — the bar over the grid (the mail toolbar's height: mailbox column toggle and + at the start,
// Day | Week | Month in the middle, ‹ Today › at the end) and the big title under it. Links only: the
// address (`?view=&d=&box=`) is the state.
import Link from "next/link"
import { ChevronLeftIcon, PanelLeft, Plus } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

import { tr } from "../chat/config"
import { BAR, glass } from "../messages/styles"
import { copy, VIEWS, type View } from "./config"
import { shiftDay } from "./days"
import { type Query, hrefFor } from "./route"
import { titleParts } from "./words"

const step = "text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring inline-flex size-8 items-center justify-center rounded-md outline-none focus-visible:ring-2"

export function CalendarBar({
  lang,
  q,
  today,
  onBoxes,
  onNew,
}: {
  lang: string
  q: Query
  today: string
  onBoxes: () => void
  onNew: () => void
}) {
  const t = tr(lang === "ar")
  const to = (patch: Partial<Query>) => hrefFor(lang, { ...q, ...patch })
  return (
    <div className={cn(BAR.cls, BAR.h, glass, "box-border")}>
      <div className="flex min-w-0 flex-1 items-center gap-0.5">
        <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.boxes)} title={t(copy.boxes)} onClick={onBoxes}>
          <PanelLeft className="rtl:-scale-x-100" />
        </Button>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.newEvent)} title={t(copy.newEvent)} onClick={onNew}>
          <Plus />
        </Button>
      </div>
      <div role="tablist" className="bg-muted flex shrink-0 items-center gap-0.5 rounded-lg p-0.5">
        {VIEWS.map((v: View) => (
          <Link
            key={v}
            href={to({ view: v })}
            role="tab"
            aria-selected={q.view === v}
            className={cn(
              "inline-flex h-7 items-center rounded-md px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              q.view === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t(copy[v])}
          </Link>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
        <Link href={to({ day: shiftDay(q.view, q.day, -1) })} aria-label={t(copy.previous)} title={t(copy.previous)} className={step}>
          <ChevronLeftIcon className="size-5 rtl:rotate-180" strokeWidth={1.75} aria-hidden />
        </Link>
        <Link
          href={to({ day: today })}
          className="hover:bg-muted focus-visible:ring-ring inline-flex h-7 items-center rounded-full border px-3 text-sm font-medium outline-none focus-visible:ring-2"
        >
          {t(copy.today)}
        </Link>
        <Link href={to({ day: shiftDay(q.view, q.day, 1) })} aria-label={t(copy.next)} title={t(copy.next)} className={step}>
          <ChevronLeftIcon className="size-5 rotate-180 rtl:rotate-0" strokeWidth={1.75} aria-hidden />
        </Link>
      </div>
    </div>
  )
}

/** "December 2026": the month bold, the year regular; a day names its full date. */
export function CalendarTitle({ lang, q, weekStart }: { lang: string; q: Query; weekStart: number }) {
  const { strong, rest } = titleParts(q.view, q.day, lang, weekStart)
  return (
    <h2 className="shrink-0 px-5 pt-3 pb-2 text-2xl" aria-live="polite">
      <span className="font-bold">{strong}</span> <span className="font-normal">{rest}</span>
    </h2>
  )
}
