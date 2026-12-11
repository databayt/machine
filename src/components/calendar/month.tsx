"use client"

// calendar — a month of whole weeks: equal cells with hairlines, the day number top-end, events as small
// coloured rows, "+N more" opening that day. The cells share the pane's height; pure view like grid.tsx.
import Link from "next/link"

import { cn } from "@/lib/utils"

import { copy } from "./config"
import type { Day } from "./days"
import { EventChip, placedByDay, tr, type Ctx } from "./grid"
import { hrefFor } from "./route"
import type { CalEvent, Column as DayColumn } from "./types"
import { dayLabel } from "./words"
import { keyOf } from "./zone"

const MAX = 3

export function MonthGrid({ ctx, weeks, month, events, columns }: { ctx: Ctx; weeks: Day[][]; month: string; events: CalEvent[]; columns: DayColumn[] }) {
  const t = tr(ctx.lang === "ar")
  const byDay = new Map(placedByDay(weeks.flat(), columns, events).map((d) => [d.day, d.list]))
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="border-border/60 grid shrink-0 grid-cols-7 border-b">
        {weeks[0].map((day) => (
          <div key={day} className="text-muted-foreground border-border/60 border-s px-2 py-1 text-end text-xs first:border-s-0">
            {dayLabel(day, ctx.lang, { weekday: "short" })}
          </div>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {weeks.map((week) => (
          <div key={week[0]} className="border-border/60 grid min-h-24 flex-1 grid-cols-7 border-b last:border-b-0">
            {week.map((day) => {
              const list = (byDay.get(day) ?? []).map((p) => p.ev)
              const on = day === ctx.today
              const out = !day.startsWith(month)
              return (
                <div
                  key={day}
                  onClick={() => ctx.onSlot(day, 9 * 60)}
                  className={cn("border-border/60 flex min-w-0 cursor-pointer flex-col gap-0.5 overflow-hidden border-s p-1 first:border-s-0", out && "bg-foreground/[0.03]")}
                >
                  <Link
                    href={hrefFor(ctx.lang, { ...ctx.q, view: "day", day })}
                    onClick={(e) => e.stopPropagation()}
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center self-end rounded-full text-xs tabular-nums outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring",
                      on && "bg-red-500 font-medium text-white hover:bg-red-500",
                      !on && out && "text-muted-foreground",
                    )}
                  >
                    {dayLabel(day, ctx.lang, { day: "numeric" })}
                  </Link>
                  {list.slice(0, MAX).map((e) => (
                    <EventChip key={keyOf(e)} ctx={ctx} ev={e} />
                  ))}
                  {list.length > MAX && (
                    <Link
                      href={hrefFor(ctx.lang, { ...ctx.q, view: "day", day })}
                      onClick={(e) => e.stopPropagation()}
                      className="text-muted-foreground hover:text-foreground px-1 text-xs"
                    >
                      +{list.length - MAX} {t(copy.more)}
                    </Link>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
