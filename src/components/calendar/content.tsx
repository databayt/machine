"use client"

// `/calendar/` — the company mailboxes' calendars in the app. Bare: no title, no toolbar, no tab row.
// The view (day, week, month), the day and the mailbox live in the address (`?view=week&d=2026-12-20&box=hi`)
// and the sidebar tree carries them as its levels; this page only draws what the address names.
// Click an empty slot for a small editor, an event for its details. The server does the scheduling:
// an event with guests is mailed by it, so nothing here sends an invitation.
import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { ChevronLeftIcon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { useVisibleInterval } from "@/lib/use-visible-interval"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { withGuestLink } from "../meeting/actions"
import { MEET_LOCATION, newMeetingUid } from "../meeting/pure"
import { useDepartment } from "../menu/use-department"
import { OpenInMachine, useInMachine } from "../shell/content"
import { OfficeCrumbs } from "../office/crumbs"
import { PageShell } from "../shell/page"
import { calColumns, calCreate, calEvent, calEvents, calCalendars, calRemove, calRsvp, calUpdate } from "./actions"
import { copy } from "./config"
import { MonthGrid, TimeGrid, type Ctx } from "./grid"
import CalendarLoading from "./loading"
import { monthGrid, shiftDay, visibleDays, weekStartFor } from "./days"
import { type Form, editable, emptyAllDay, emptyForm, eventToForm, formToDraft } from "./form"
import { addressOf, defaultBox, hrefFor, readQuery } from "./route"
import { errorCode, errorText, viewLabel } from "./words"
import { localParts, localZone, rangeFor, todayIn } from "./zone"
import { DetailsDialog } from "./details"
import { EditorDialog } from "./sheet"
import type { Answer, CalEvent, CalInfo, Column } from "./types"

type Sheet =
  | { kind: "new"; form: Form }
  | { kind: "view"; ev: CalEvent }
  /** `base` is what the change is written against: for a series, the series itself, not one occurrence. */
  | { kind: "edit"; ev: CalEvent; base: CalEvent; form: Form }

/** A minute counter for the line that marks now. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useVisibleInterval(() => setNow(Date.now()), 60_000)
  return now
}

export default function Calendar({ lang }: { lang: Locale }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const params = useSearchParams()
  const router = useRouter()
  const { dept } = useDepartment()
  const tz = useMemo(localZone, [])
  const now = useNow()
  const today = todayIn(tz, now)
  const weekStart = weekStartFor(lang)

  const asked = readQuery(params, today)
  // No mailbox in the address: the department's own (sales for sales and business, hi@ for the rest).
  const q = params.get("box") || params.get("item") ? asked : { ...asked, box: defaultBox(dept) }
  const address = addressOf(q.box)
  const range = rangeFor(q.view, q.day, weekStart, tz)
  const days = visibleDays(q.view, q.day, weekStart)

  const [calendars, setCalendars] = useState<CalInfo[]>([])
  const [events, setEvents] = useState<CalEvent[]>([])
  const [columns, setColumns] = useState<Column[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!inApp) return
    let live = true
    setLoading(true)
    Promise.all([calCalendars(address), calEvents(address, range.from, range.to)])
      // Rust orders each day's events and places them side by side.
      .then(async ([cals, list]) => [cals, list, await calColumns(list, days, tz)] as const)
      .then(([cals, list, cols]) => {
        if (!live) return
        setCalendars(cals)
        setEvents(list)
        setColumns(cols)
        setError(null)
      })
      .catch((e) => {
        if (!live) return
        setEvents([])
        setColumns([])
        setError(e)
      })
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inApp, address, range.from, range.to, version])

  // ← → move a step (mirrored in Arabic), T goes to today, N starts an event.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      if (sheet || e.metaKey || e.ctrlKey || e.altKey) return
      if (target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName))) return
      const go = (href: string) => router.push(href)
      const flip = isAr ? -1 : 1
      if (e.key === "ArrowRight") go(hrefFor(lang, { ...q, day: shiftDay(q.view, q.day, (1 * flip) as 1 | -1) }))
      else if (e.key === "ArrowLeft") go(hrefFor(lang, { ...q, day: shiftDay(q.view, q.day, (-1 * flip) as 1 | -1) }))
      else if (e.key === "t" || e.key === "T") go(hrefFor(lang, { ...q, day: today }))
      else if (e.key === "n" || e.key === "N") openSlot(q.day === today ? today : q.day, localParts(now, tz).minutes)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, q.view, q.day, q.box, today, isAr, lang])

  if (inApp === null) return <CalendarLoading />
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  // A new event goes to the first calendar this mailbox may write to.
  const target = calendars.find((c) => !c.readOnly)
  const connect = error !== null && ["not_connected", "bad_password"].includes(errorCode(error))

  function openSlot(day: string, minutes: number) {
    setSheet({ kind: "new", form: minutes < 0 ? emptyAllDay(day) : emptyForm(day, Math.floor(minutes / 30) * 30) })
  }

  async function openEdit(ev: CalEvent) {
    // A series is written against the series itself: an occurrence's own times would move its start.
    let base = ev
    if (ev.recurring) base = await calEvent(address, ev.href)
    setSheet({ kind: "edit", ev, base, form: eventToForm(base, tz) })
  }

  async function save(form: Form) {
    const base = formToDraft(form, tz)
    if (!base) throw "invalid"
    if (sheet?.kind === "edit") {
      // The link is made from the event's own id. An existing event is an update, so the server may mail guests again.
      const draft = await withGuestLink(base, sheet.base.uid, lang)
      await calUpdate(address, sheet.base.href, sheet.base.etag ?? "", draft)
    } else {
      if (!target) throw "forbidden"
      // A meeting's link must already be in the event when the server mails the invitations, so its id is chosen here.
      const uid = base.location === MEET_LOCATION ? newMeetingUid() : undefined
      const draft = uid ? { ...(await withGuestLink(base, uid, lang)), uid } : base
      await calCreate(address, target.href, draft)
    }
    setSheet(null)
    reload()
  }

  const ctx: Ctx = {
    lang,
    tz,
    today,
    nowMin: localParts(now, tz).minutes,
    q,
    calendars,
    onSlot: openSlot,
    onOpen: (ev) => setSheet({ kind: "view", ev }),
  }
  const readOnly = (ev: CalEvent) => calendars.find((c) => c.href === ev.calendar)?.readOnly ?? false

  return (
    <PageShell crumbs={<OfficeCrumbs lang={lang} />} title={t(copy.title)} className="max-w-6xl gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-lg font-medium" aria-live="polite">
          {viewLabel(q.view, q.day, lang, weekStart)}
        </h2>
        <span className="flex items-center">
          <StepLink href={hrefFor(lang, { ...q, day: shiftDay(q.view, q.day, -1) })} label={t(copy.previous)} />
          <StepLink href={hrefFor(lang, { ...q, day: shiftDay(q.view, q.day, 1) })} label={t(copy.next)} flip />
        </span>
      </div>

      {connect ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-muted-foreground text-sm">{t(copy.needMail)}</p>
          <Link
            href={`/${lang}/messages/`}
            className="bg-foreground text-background hover:bg-foreground/90 inline-flex h-9 items-center rounded-full px-5 text-sm font-medium transition-colors"
          >
            {t(copy.openMessages)}
          </Link>
        </div>
      ) : (
        <>
          {error !== null && (
            <p role="alert" className="text-destructive text-sm">
              {t(errorText(error))}
            </p>
          )}
          {/* The grid needs no events to be useful: it stays, dimmed, while a range loads. The outline is only for opening the page. */}
          <div className={cn("transition-opacity", loading && "opacity-60")}>
            {q.view === "month" ? (
              <MonthGrid ctx={ctx} {...monthGrid(q.day, weekStart)} events={events} columns={columns} />
            ) : (
              <TimeGrid ctx={ctx} days={days} events={events} columns={columns} />
            )}
          </div>
        </>
      )}

      {sheet?.kind === "view" && (
        <DetailsDialog
          lang={lang}
          tz={tz}
          address={address}
          ev={sheet.ev}
          canEdit={editable(sheet.ev, address, readOnly(sheet.ev))}
          onEdit={() => openEdit(sheet.ev).catch((e) => setError(e))}
          onDelete={async () => {
            await calRemove(address, sheet.ev.href, sheet.ev.etag ?? "")
            setSheet(null)
            reload()
          }}
          onAnswer={async (a: Answer) => {
            const next = await calRsvp(address, sheet.ev.uid, a)
            setSheet({ kind: "view", ev: { ...sheet.ev, mine: next.mine, guests: next.guests } })
            reload()
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {(sheet?.kind === "new" || sheet?.kind === "edit") && (
        <EditorDialog
          key={sheet.kind === "edit" ? sheet.ev.href : "new"}
          lang={lang}
          form={sheet.form}
          editing={sheet.kind === "edit"}
          repeats={sheet.kind === "edit" && sheet.ev.recurring}
          onSave={save}
          onClose={() => setSheet(null)}
        />
      )}
    </PageShell>
  )
}

/** A quiet chevron that steps the view; it points the way the week reads (mirrored in Arabic). */
function StepLink({ href, label, flip = false }: { href: string; label: string; flip?: boolean }) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className="text-muted-foreground hover:text-foreground focus-visible:text-foreground inline-flex size-8 items-center justify-center rounded-full outline-none"
    >
      <ChevronLeftIcon className={cn("size-5 rtl:rotate-180", flip && "rotate-180 rtl:rotate-0")} strokeWidth={1.75} aria-hidden />
    </Link>
  )
}
