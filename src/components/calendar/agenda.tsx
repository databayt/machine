"use client"

// calendar — what is left on the company calendars, for the home screen to place. `useAgenda` reads
// both mailboxes that are connected on this computer (a mailbox that is not is left out, silently);
// `AgendaBlock` is a small list of the result. Neither draws a title or a toolbar.
import { useMemo } from "react"
import Link from "next/link"
import { isTauri } from "@tauri-apps/api/core"

import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { BOXES, copy, type BoxId } from "./config"
import { addDays, type Day } from "./days"
import { hrefFor } from "./route"
import { timeLabel } from "./words"
import { agendaOf, instantOf, isoOf, keyOf, localZone, spanOf, todayIn } from "./zone"
import type { CalEvent } from "./types"
import { DAY_EVENTS_MS, useDayEvents } from "./use-day-events"

/** How often Rust reads the calendars again while a window is looking. */
export const AGENDA_POLL_MS = DAY_EVENTS_MS

export interface AgendaItem extends CalEvent {
  /** The mailbox it came from. */
  box: BoxId
}

export interface Agenda {
  items: AgendaItem[]
  loading: boolean
  /** At least one mailbox answered (a person who has connected none sees no agenda at all). */
  connected: boolean
}

/** Running and upcoming events of the next `days` days (today first), soonest first, both mailboxes. */
export function useAgenda(days = 1): Agenda {
  const tz = useMemo(localZone, [])
  const inApp = isTauri()
  // The window starts at this computer's midnight; after midnight the next render asks for the new day.
  const today: Day = todayIn(tz, Date.now())
  const from = isoOf(instantOf(today, 0, tz))
  const to = isoOf(instantOf(addDays(today, Math.max(1, days)), 0, tz))
  const { value, loaded, now } = useDayEvents("agenda", BOXES.map((b) => b.address), from, to, inApp)

  return useMemo(() => {
    if (!inApp) return { items: [], loading: false, connected: false }
    if (!loaded) return { items: [], loading: true, connected: false }
    const seen = new Set<string>()
    const items: AgendaItem[] = []
    BOXES.forEach((b, i) => {
      for (const e of agendaOf(value?.[i] ?? [], now, tz, days)) {
        // The same meeting on both calendars is one line (its address differs per mailbox, its id does not).
        const key = `${e.uid}@${e.start}`
        if (seen.has(key)) continue
        seen.add(key)
        items.push({ ...e, box: b.id })
      }
    })
    items.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start))
    return { items, loading: false, connected: (value ?? []).some((l) => l !== null) }
  }, [inApp, loaded, value, now, tz, days])
}

/** A small list of the agenda: time, title; an event opens its day on the calendar. Nothing outside the app. */
export function AgendaBlock({ lang, days = 1, className }: { lang: Locale; days?: number; className?: string }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)
  const tz = useMemo(localZone, [])
  const { items, loading, connected } = useAgenda(days)
  if (loading || !connected) return null
  if (!items.length) return <p className={cn("text-muted-foreground text-sm", className)}>{t(copy.agendaEmpty)}</p>
  return (
    <ul aria-label={t(copy.agenda)} className={cn("flex flex-col gap-1.5", className)}>
      {items.map((e) => (
        <li key={`${e.box}:${keyOf(e)}`}>
          <Link
            href={hrefFor(lang, { view: "day", day: spanOf(e, tz).startDay, box: e.box })}
            className="hover:bg-foreground/[0.05] focus-visible:bg-foreground/[0.07] flex items-baseline gap-3 rounded-md px-2 py-1 text-sm outline-none"
          >
            <span className="text-muted-foreground w-20 shrink-0 text-xs tabular-nums">
              {e.allDay ? t(copy.allDay) : timeLabel(Date.parse(e.start), tz, lang)}
            </span>
            <span className="min-w-0 flex-1 truncate" dir="auto">
              {e.title || t(copy.noTitle)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
