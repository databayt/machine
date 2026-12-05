"use client"

// Today's events for the sidebar's Office section: both mailboxes' calendars, the day in this computer's
// zone, time + title. An event that is a Kun meeting gets a Join link into the meeting room.
import { Video } from "lucide-react"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import type { Locale } from "@/components/local/config"

import { calEvents } from "../calendar/actions"
import { addDays, eventsOn, instantOf, isoOf, keyOf, localZone, timeLabel, todayIn } from "../calendar/pure"
import type { CalEvent } from "../calendar/types"
import { tr } from "../chat/config"
import { isMeeting, meetingHref } from "../meeting/pure"
import { copy } from "./config"
import { useVisibleInterval } from "@/lib/use-visible-interval"

/** A calendar can hold the same event for both mailboxes (a shared guest list): once is enough. */
function dedupe(list: CalEvent[]): CalEvent[] {
  const seen = new Set<string>()
  return list.filter((e) => {
    const k = `${e.uid}@${e.start}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export function TodayEvents({ lang, addresses }: { lang: Locale; addresses: string[] }) {
  const t = tr(lang === "ar")
  const [events, setEvents] = useState<CalEvent[] | null>(null)
  const key = addresses.join("|")
  const reload = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (addresses.length === 0) {
      setEvents([])
      return
    }
    let live = true
    const load = () => {
      const tz = localZone()
      const day = todayIn(tz, Date.now())
      const from = isoOf(instantOf(day, 0, tz))
      const to = isoOf(instantOf(addDays(day, 1), 0, tz))
      void Promise.all(addresses.map((a) => calEvents(a, from, to).catch(() => [] as CalEvent[]))).then((lists) => {
        if (live) setEvents(eventsOn(dedupe(lists.flat()), day, tz).filter((e) => !e.cancelled))
      })
    }
    load()
    reload.current = load
    return () => {
      live = false
      reload.current = null
    }
    // `addresses` is read through its joined key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useVisibleInterval(() => reload.current?.(), 300_000)

  if (events === null) return null
  if (events.length === 0) return <p className="text-muted-foreground px-2 py-1 text-xs">{t(copy.noEventsToday)}</p>
  const tz = localZone()
  return (
    <ul className="flex flex-col gap-0.5">
      {events.map((e) => (
        <li key={keyOf(e)} className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-sm">
          <span className="text-muted-foreground w-16 shrink-0 text-xs tabular-nums">{e.allDay ? t(copy.allDay) : timeLabel(Date.parse(e.start), tz, lang)}</span>
          <span className="min-w-0 flex-1 truncate" dir="auto" title={e.title}>
            {e.title}
          </span>
          {isMeeting(e.location) && (
            <Link href={meetingHref(lang, e.uid, e.title)} aria-label={`${t(copy.join)}: ${e.title}`} className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium">
              <Video className="size-3" aria-hidden />
              {t(copy.join)}
            </Link>
          )}
        </li>
      ))}
    </ul>
  )
}
