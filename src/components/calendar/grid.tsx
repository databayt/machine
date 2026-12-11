"use client"

// calendar — the three drawings: a time grid for a day or a week, and a month of cells. Pure view:
// events and the clicks come in, nothing is fetched here. Logical properties throughout, so the same
// markup reads right-to-left in Arabic.
import { useEffect, useRef } from "react"
import Link from "next/link"

import { cn } from "@/lib/utils"

import { copy, HOUR_PX, MIN_DRAW_MINUTES, SLOT_MINUTES } from "./config"
import type { Day } from "./days"
import { type Query, hrefFor } from "./route"
import type { CalEvent, CalInfo, Column as DayColumn, Slot } from "./types"
import { dayLabel, hourLabel, timeLabel } from "./words"
import { keyOf } from "./zone"

export interface Ctx {
  lang: string
  tz: string
  /** Today in the viewer's zone. */
  today: Day
  /** Minutes since midnight now, for the line on today's column. */
  nowMin: number
  q: Query
  calendars: CalInfo[]
  onSlot: (day: Day, minutes: number) => void
  onOpen: (ev: CalEvent) => void
}

/** An event on a day with the place rust gave it there. */
export interface Placed {
  ev: CalEvent
  slot: Slot
}

/** The events of each day, in rust's order: a day rust sent nothing for (not loaded yet) has none. */
export function placedByDay(days: Day[], columns: DayColumn[], events: CalEvent[]): { day: Day; list: Placed[] }[] {
  const byDay = new Map(columns.map((c) => [c.day, c.slots]))
  return days.map((day) => ({ day, list: (byDay.get(day) ?? []).flatMap((slot) => (events[slot.index] ? [{ ev: events[slot.index], slot }] : [])) }))
}

export const tr = (isAr: boolean) => (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)

/** The calendar's own colour for an event, when the server gave one. */
function tint(ctx: Ctx, ev: CalEvent): React.CSSProperties | undefined {
  const color = ctx.calendars.find((c) => c.href === ev.calendar)?.color
  return color ? { backgroundColor: `${color}26`, borderInlineStartColor: color } : undefined
}

const chip =
  "block w-full truncate rounded-[5px] border-s-[3px] border-foreground/30 bg-foreground/[0.07] px-1.5 py-px text-start text-xs leading-tight outline-none transition-colors hover:bg-foreground/[0.12] focus-visible:ring-2 focus-visible:ring-ring"

export function EventChip({ ctx, ev }: { ctx: Ctx; ev: CalEvent }) {
  const t = tr(ctx.lang === "ar")
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        ctx.onOpen(ev)
      }}
      className={cn(chip, ev.cancelled && "line-through opacity-60")}
      style={tint(ctx, ev)}
      dir="auto"
    >
      {!ev.allDay && <span className="text-muted-foreground me-1 tabular-nums">{timeLabel(Date.parse(ev.start), ctx.tz, ctx.lang)}</span>}
      {ev.title || t(copy.noTitle)}
    </button>
  )
}

/** The weekday and date number over a column; a link to that day. Today's number sits in a red circle. */
function ColumnHead({ ctx, day }: { ctx: Ctx; day: Day }) {
  const on = day === ctx.today
  return (
    <Link
      href={hrefFor(ctx.lang, { ...ctx.q, view: "day", day })}
      className="flex items-center justify-center gap-1.5 py-1.5 text-xs outline-none hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.06]"
    >
      <span className={cn("text-muted-foreground", on && "text-red-500")}>{dayLabel(day, ctx.lang, { weekday: "short" })}</span>
      <span className={cn("flex size-7 items-center justify-center rounded-full text-base tabular-nums", on && "bg-red-500 font-medium text-white")}>
        {dayLabel(day, ctx.lang, { day: "numeric" })}
      </span>
    </Link>
  )
}

const GUTTER = "w-14 shrink-0"

/** A day or a week: day heads and the all-day strip stay put, the hours scroll inside the grid. */
export function TimeGrid({ ctx, days, events, columns }: { ctx: Ctx; days: Day[]; events: CalEvent[]; columns: DayColumn[] }) {
  const t = tr(ctx.lang === "ar")
  const scroller = useRef<HTMLDivElement>(null)
  const first = days[0]
  // Open at the working morning, not at midnight.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 7 * HOUR_PX
  }, [first])

  const perDay = placedByDay(days, columns, events)
  const hasAllDay = perDay.some((d) => d.list.some((p) => p.ev.allDay))
  const week = days.length > 1
  const gutter = "[scrollbar-gutter:stable]"

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className={cn("border-border/60 shrink-0 overflow-hidden border-b", gutter)}>
        {week && (
          <div className="flex">
            <div className={GUTTER} aria-hidden />
            {days.map((day) => (
              <div key={day} className="border-border/60 min-w-0 flex-1 border-s">
                <ColumnHead ctx={ctx} day={day} />
              </div>
            ))}
          </div>
        )}
        {hasAllDay && (
          <div className="border-border/60 flex border-t">
            <div className={cn(GUTTER, "text-muted-foreground flex items-center justify-center text-[11px]")}>{t(copy.allDay)}</div>
            {perDay.map(({ day, list }) => (
              <div
                key={day}
                onClick={() => ctx.onSlot(day, -1)}
                className="border-border/60 flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 border-s p-0.5"
              >
                {list
                  .filter((p) => p.ev.allDay)
                  .map((p) => (
                    <EventChip key={keyOf(p.ev)} ctx={ctx} ev={p.ev} />
                  ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <div ref={scroller} className={cn("min-h-0 flex-1 overflow-y-auto", gutter)}>
        <div className="relative flex" style={{ height: 24 * HOUR_PX }}>
          <div className={cn(GUTTER, "relative")} aria-hidden>
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <span
                key={h}
                className="text-muted-foreground absolute end-2 -translate-y-1/2 text-[11px] tabular-nums"
                style={{ top: h * HOUR_PX }}
              >
                {hourLabel(h, ctx.lang)}
              </span>
            ))}
          </div>
          {perDay.map(({ day, list }) => (
            <Column key={day} ctx={ctx} day={day} list={list.filter((p) => !p.ev.allDay)} />
          ))}
        </div>
      </div>
    </div>
  )
}

function Column({ ctx, day, list }: { ctx: Ctx; day: Day; list: Placed[] }) {
  const t = tr(ctx.lang === "ar")
  return (
    <div
      className="relative min-w-0 flex-1 border-border/60 cursor-pointer border-s"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        const raw = ((e.clientY - r.top) / HOUR_PX) * 60
        ctx.onSlot(day, Math.min(1439, Math.floor(raw / SLOT_MINUTES) * SLOT_MINUTES))
      }}
      aria-label={dayLabel(day, ctx.lang, { weekday: "long", month: "long", day: "numeric" })}
    >
      {Array.from({ length: 24 }, (_, h) => (
        <div key={h} className="border-border/50 border-t" style={{ height: HOUR_PX }} />
      ))}
      {day === ctx.today && (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: (ctx.nowMin / 60) * HOUR_PX }}>
          <span className="-ms-1 size-2 rounded-full bg-red-500" />
          <span className="h-px flex-1 bg-red-500" />
        </div>
      )}
      {list.map(({ ev: e, slot: p }) => {
        const key = keyOf(e)
        const { startMin, endMin } = p
        const height = Math.max(endMin - startMin, MIN_DRAW_MINUTES)
        return (
          <button
            key={key}
            type="button"
            onClick={(ev) => {
              ev.stopPropagation()
              ctx.onOpen(e)
            }}
            className={cn(
              "absolute overflow-hidden rounded-md border-s-[3px] border-foreground/40 bg-background px-1.5 py-0.5 text-start text-xs leading-tight shadow-sm ring-1 ring-foreground/10 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
              e.cancelled && "line-through opacity-60",
            )}
            style={{
              top: (startMin / 60) * HOUR_PX,
              height: (height / 60) * HOUR_PX - 2,
              insetInlineStart: `${(p.col / p.cols) * 100}%`,
              width: `calc(${100 / p.cols}% - 2px)`,
              ...tint(ctx, e),
            }}
            dir="auto"
          >
            <span className="block truncate font-medium">{e.title || t(copy.noTitle)}</span>
            {height >= 40 && (
              <span className="text-muted-foreground block truncate tabular-nums">
                {timeLabel(Date.parse(e.start), ctx.tz, ctx.lang)}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
