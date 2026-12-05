"use client"

// calendar — what is left on the company calendars, for the home screen to place. `useAgenda` reads
// both mailboxes that are connected on this computer (a mailbox that is not is left out, silently);
// `AgendaBlock` is a small list of the result. Neither draws a title or a toolbar.
import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { isTauri } from "@tauri-apps/api/core"

import type { Locale } from "@/components/local/config"
import { useVisibleInterval } from "@/lib/use-visible-interval"
import { cn } from "@/lib/utils"

import { calEvents } from "./actions"
import { BOXES, copy, type BoxId } from "./config"
import { addDays, agendaOf, hrefFor, instantOf, isoOf, keyOf, localZone, spanOf, timeLabel, todayIn, type Day } from "./pure"
import type { CalEvent } from "./types"

/** How often the agenda asks again. */
export const AGENDA_POLL_MS = 300_000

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
  const [state, setState] = useState<Agenda>({ items: [], loading: true, connected: false })
  const tz = useMemo(localZone, [])

  const reload = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!isTauri()) {
      setState({ items: [], loading: false, connected: false })
      return
    }
    let live = true
    async function load() {
      const now = Date.now()
      const today: Day = todayIn(tz, now)
      const from = isoOf(instantOf(today, 0, tz))
      const to = isoOf(instantOf(addDays(today, Math.max(1, days)), 0, tz))
      const got = await Promise.all(
        BOXES.map((b) =>
          calEvents(b.address, from, to).then(
            (list) => ({ box: b.id, list, ok: true }),
            () => ({ box: b.id, list: [] as CalEvent[], ok: false }),
          ),
        ),
      )
      if (!live) return
      const seen = new Set<string>()
      const items: AgendaItem[] = []
      for (const g of got) {
        for (const e of agendaOf(g.list, now, tz, days)) {
          // The same meeting on both calendars is one line (its address differs per mailbox, its id does not).
          const key = `${e.uid}@${e.start}`
          if (seen.has(key)) continue
          seen.add(key)
          items.push({ ...e, box: g.box })
        }
      }
      items.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start))
      setState({ items, loading: false, connected: got.some((g) => g.ok) })
    }
    void load()
    reload.current = () => void load()
    return () => {
      live = false
      reload.current = null
    }
  }, [days, tz])
  useVisibleInterval(() => reload.current?.(), AGENDA_POLL_MS)

  return state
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
