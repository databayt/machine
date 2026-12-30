"use client"

// `/meeting/` with no room — the Google Meet home: a new meeting, a link or code to join, and today's meetings.
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { PanelLeft, Video } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { calCalendars, calCreate } from "../calendar/actions"
import { dayLabel, timeLabel } from "../calendar/words"
import { isoOf, keyOf, localZone, todayIn } from "../calendar/zone"
import { tr } from "../chat/config"
import { useTodayEvents } from "../messages/today"
import { BAR, glass } from "../messages/styles"
import { useOffice } from "../office/state"
import { openUrl } from "../sales/actions"
import { withGuestLink } from "./actions"
import { copy } from "./config"
import { guestRoomOf, isMeeting, MEET_LOCATION, meetingHref, newMeetingUid, parseJoinInput, quickTitle } from "./pure"

export function MeetingLanding({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const router = useRouter()
  const { connectedList, toggleBoxes } = useOffice()
  const events = useTodayEvents(connectedList)
  const [code, setCode] = useState("")
  const [now, setNow] = useState(() => Date.now())
  const tz = localZone()
  const address = connectedList[0] ?? null
  // A guest link from before links carried the uid: today's calendar may know it, else the browser opens it.
  const guestRoom = guestRoomOf(code)
  const joinUid = parseJoinInput(code) ?? (guestRoom ? (events?.find((e) => e.location.includes(guestRoom))?.uid ?? null) : null)
  const inBrowser = !joinUid && guestRoom !== null

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  /** The room opens at once, with or without a mailbox; the calendar's copy is written behind it and the call does not depend on it. */
  function create() {
    const uid = newMeetingUid()
    const title = quickTitle(lang)
    if (address) void addToCalendar(address, uid, title).catch((e: unknown) => console.warn("the meeting is not in the calendar:", e))
    router.push(meetingHref(lang, uid, title, true))
  }

  async function addToCalendar(mailbox: string, uid: string, title: string) {
    const calendar = (await calCalendars(mailbox)).find((c) => !c.readOnly)
    if (!calendar) return
    const base = { title, start: isoOf(now), end: isoOf(now + 30 * 60_000), allDay: false, zone: tz, location: MEET_LOCATION, description: "", guests: [] as string[] }
    await calCreate(mailbox, calendar.href, { ...(await withGuestLink(base, uid, lang)), uid })
  }

  function join() {
    if (joinUid) router.push(meetingHref(lang, joinUid, ""))
    else if (inBrowser) void openUrl(code.trim()).catch(() => undefined)
  }

  const clock = `${timeLabel(now, tz, lang)} · ${dayLabel(todayIn(tz, now), lang)}`

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className={cn(BAR.cls, BAR.h, glass, "box-border")}>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={t(copy.boxes)} title={t(copy.boxes)} onClick={toggleBoxes}>
          <PanelLeft className="rtl:-scale-x-100" />
        </Button>
        <span className="text-muted-foreground ms-auto px-2 text-sm tabular-nums">{clock}</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6 py-12">
        <div className="flex w-full max-w-xl flex-col items-center gap-8 pt-[6vh]">
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t(copy.headline)}</h1>
            <p className="text-muted-foreground text-base">{t(copy.sub)}</p>
          </div>
          <div className="flex w-full flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-center">
            <Button type="button" size="lg" className="rounded-full px-5" onClick={create}>
              <Video aria-hidden />
              {t(copy.newMeeting)}
            </Button>
            <form
              className="flex min-w-0 flex-1 items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                join()
              }}
            >
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t(copy.codePlaceholder)} aria-label={t(copy.codePlaceholder)} dir="auto" className="h-10 rounded-full px-4" />
              <Button type="submit" variant="ghost" size="lg" className="rounded-full" disabled={!joinUid && !inBrowser}>
                {t(copy.joinBtn)}
              </Button>
            </form>
          </div>
          {inBrowser && <p className="text-muted-foreground -mt-4 text-sm">{t(copy.joinInBrowser)}</p>}
          <section className="flex w-full flex-col gap-2" aria-label={t(copy.today)}>
            <h2 className="text-muted-foreground px-1 text-sm font-medium">{t(copy.today)}</h2>
            {events === null ? null : events.length === 0 ? (
              <p className="text-muted-foreground px-1 text-sm">{t(copy.noMeetings)}</p>
            ) : (
              <ul className="border-border/60 flex flex-col divide-y rounded-2xl border">
                {events.map((e) => (
                  <li key={keyOf(e)} className="flex min-w-0 items-center gap-3 px-4 py-3">
                    <span className="text-muted-foreground w-20 shrink-0 text-sm tabular-nums">{e.allDay ? t(copy.allDay) : timeLabel(Date.parse(e.start), tz, lang)}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium" dir="auto" title={e.title}>
                      {e.title}
                    </span>
                    {isMeeting(e.location) && (
                      <Button type="button" size="sm" className="rounded-full" onClick={() => router.push(meetingHref(lang, e.uid, e.title))}>
                        <Video aria-hidden />
                        {t(copy.joinBtn)}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
