"use client"

// Today's events for the sidebar's Office section: both mailboxes' calendars, the day in this computer's
// zone, time + title. An event that is a Kun meeting gets a Join link into the meeting room.
import { Video } from "lucide-react"
import Link from "next/link"
import { useMemo } from "react"

import type { Locale } from "@/components/local/config"

import { addDays } from "../calendar/days"
import { timeLabel } from "../calendar/words"
import { eventsOn, instantOf, isoOf, keyOf, localZone, todayIn } from "../calendar/zone"
import type { CalEvent } from "../calendar/types"
import { useDayEvents } from "../calendar/use-day-events"
import { tr } from "../chat/config"
import { isMeeting, meetingHref } from "../meeting/pure"
import { copy } from "./config"
import { useInMachine } from "../shell/content"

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

/** Today's events over these mailboxes' calendars (null until known). Shared by the sidebar's Calendar count and the list below it. */
export function useTodayEvents(addresses: string[]): CalEvent[] | null {
  const inApp = useInMachine()
  // The day in this computer's zone; after midnight the next render asks for the new one. Rust reads both calendars every
  // five minutes while this window holds the lease and sends the lists when they changed.
  const tz = localZone()
  const day = todayIn(tz, Date.now())
  const from = isoOf(instantOf(day, 0, tz))
  const to = isoOf(instantOf(addDays(day, 1), 0, tz))
  const { value, loaded } = useDayEvents("today", addresses, from, to, inApp === true)
  return useMemo(
    () => (addresses.length === 0 ? [] : loaded ? eventsOn(dedupe((value ?? []).flatMap((l) => l ?? [])), day, tz).filter((e) => !e.cancelled) : null),
    [addresses.length, loaded, value, day, tz],
  )
}

export function TodayEvents({ lang, events }: { lang: Locale; events: CalEvent[] | null }) {
  const t = tr(lang === "ar")
  const tz = localZone()
  if (events === null) return null
  if (events.length === 0) return <p className="text-muted-foreground px-2 py-1 text-xs">{t(copy.noEventsToday)}</p>
  return (
    <ul className="flex flex-col gap-0.5">
      {events.map((e) => (
        <li key={keyOf(e)} className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-sm">
          <span className="text-muted-foreground w-16 shrink-0 text-xs tabular-nums">{e.allDay ? t(copy.allDay) : timeLabel(Date.parse(e.start), tz, lang)}</span>
          <span className="min-w-0 flex-1 truncate" dir="auto" title={e.title}>
            {e.title}
          </span>
          {isMeeting(e.location) && (
            <Link
              href={meetingHref(lang, e.uid, e.title)}
              aria-label={`${t(copy.join)}: ${e.title}`}
              className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
            >
              <Video className="size-3" aria-hidden />
              {t(copy.join)}
            </Link>
          )}
        </li>
      ))}
    </ul>
  )
}
