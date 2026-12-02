"use client"

// calendar — the small windows: the editor (a new event or a change) and the details of one event.
// Both are plain dialogs over the page; the page behind them is not a toolbar of anything.
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { NotebookPenIcon, VideoIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"

import { SuggestInput } from "../contacts/suggest"
import { CopyGuestLink } from "../meeting/copylink"
import { guestUrlOf, isMeeting, MEET_LOCATION, meetingHref } from "../meeting/pure"
import { notesCreate, notesLinked } from "../notes/actions"
import { NoteTile } from "../notes/tile"
import { notesHref } from "../notes/pure"
import type { NoteFile } from "../notes/types"

import { copy } from "./config"
import { errorText, statusText, whenText, type Form } from "./pure"
import type { Answer, CalEvent, Guest } from "./types"

const tr = (isAr: boolean) => (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)

const field =
  "dark:bg-input/30 border-input w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] md:text-sm"

const label = "text-muted-foreground mb-1 block text-xs"

const dot: Record<Answer, string> = {
  none: "bg-foreground/30",
  accepted: "bg-emerald-500",
  tentative: "bg-amber-500",
  declined: "bg-red-500",
}

function ErrorLine({ error, isAr }: { error: unknown; isAr: boolean }) {
  if (!error) return null
  return (
    <p role="alert" className="text-destructive text-sm">
      {tr(isAr)(errorText(error))}
    </p>
  )
}

/** The editor: title, when, where, notes, guests. `onSave` rejects with a code, shown in place. */
export function EditorDialog({
  lang,
  form: initial,
  editing,
  repeats,
  onSave,
  onClose,
}: {
  lang: string
  form: Form
  /** A change to an existing event, not a new one. */
  editing: boolean
  /** The event repeats: a change applies to the whole series. */
  repeats: boolean
  onSave: (form: Form) => Promise<void>
  onClose: () => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [form, setForm] = useState<Form>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onSave(form)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto" dir={isAr ? "rtl" : "ltr"}>
        <DialogTitle>{t(editing ? copy.editEvent : copy.newEvent)}</DialogTitle>
        <DialogDescription className="sr-only">{t(copy.title)}</DialogDescription>
        <form onSubmit={submit} className="mt-3 flex flex-col gap-3">
          <label>
            <span className={label}>{t(copy.titleLabel)}</span>
            <Input autoFocus value={form.title} onChange={(e) => set("title", e.target.value)} dir="auto" maxLength={300} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.allDay} onChange={(e) => set("allDay", e.target.checked)} className="size-4" />
            {t(copy.allDayLabel)}
          </label>
          <div className="grid grid-cols-2 gap-x-3 gap-y-3" dir="ltr">
            <label className={cn(form.allDay && "col-span-2")}>
              <span className={label}>{t(copy.starts)}</span>
              <Input type="date" value={form.startDay} onChange={(e) => set("startDay", e.target.value)} />
            </label>
            {!form.allDay && (
              <label>
                <span className={label}>&nbsp;</span>
                <Input type="time" aria-label={t(copy.starts)} value={form.startTime} onChange={(e) => set("startTime", e.target.value)} />
              </label>
            )}
            <label className={cn(form.allDay && "col-span-2")}>
              <span className={label}>{t(copy.ends)}</span>
              <Input type="date" value={form.endDay} onChange={(e) => set("endDay", e.target.value)} />
            </label>
            {!form.allDay && (
              <label>
                <span className={label}>&nbsp;</span>
                <Input type="time" aria-label={t(copy.ends)} value={form.endTime} onChange={(e) => set("endTime", e.target.value)} />
              </label>
            )}
          </div>
          <label className="flex items-center justify-between gap-3 text-sm">
            {t(copy.meetingSwitch)}
            <Switch
              aria-label={t(copy.meetingSwitch)}
              checked={isMeeting(form.location)}
              onCheckedChange={(on) => set("location", on ? MEET_LOCATION : "")}
            />
          </label>
          <label>
            <span className={label}>{t(copy.location)}</span>
            <Input value={form.location} onChange={(e) => set("location", e.target.value)} dir="auto" maxLength={300} />
          </label>
          <label>
            <span className={label}>{t(copy.guests)}</span>
            <SuggestInput value={form.guests} onChange={(v) => set("guests", v)} isAr={isAr} dir="ltr" autoComplete="off" spellCheck={false} placeholder="name@example.com, …" />
            <span className="text-muted-foreground mt-1 block text-xs">{t(copy.guestsHint)}</span>
          </label>
          <label>
            <span className={label}>{t(copy.description)}</span>
            <textarea value={form.description} onChange={(e) => set("description", e.target.value)} rows={3} className={field} dir="auto" maxLength={8000} />
          </label>
          {repeats && <p className="text-muted-foreground text-xs">{t(copy.repeats)}</p>}
          <ErrorLine error={error} isAr={isAr} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              {t(copy.cancel)}
            </Button>
            <Button type="submit" disabled={busy || !form.title.trim()}>
              {t(busy ? copy.saving : copy.save)}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function GuestRow({ g, isAr }: { g: Guest; isAr: boolean }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dot[g.answer])} />
      <span className="min-w-0 flex-1 truncate" dir="auto">
        {g.name.trim() || g.addr}
        {g.name.trim() && (
          <span className="text-muted-foreground ms-1 text-xs" dir="ltr">
            {g.addr}
          </span>
        )}
      </span>
      <span className="text-muted-foreground shrink-0 text-xs">{tr(isAr)(statusText(g.answer))}</span>
    </li>
  )
}

/** One event: when, where, notes, who and what they said; edit and delete when allowed; answer if invited. */
export function DetailsDialog({
  lang,
  tz,
  address,
  ev,
  canEdit,
  onEdit,
  onDelete,
  onAnswer,
  onClose,
}: {
  lang: string
  tz: string
  /** The mailbox being shown. */
  address: string
  ev: CalEvent
  canEdit: boolean
  onEdit: () => void
  onDelete: () => Promise<void>
  onAnswer: (a: Answer) => Promise<void>
  onClose: () => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const router = useRouter()
  const [linked, setLinked] = useState<NoteFile[]>([])
  useEffect(() => {
    let live = true
    notesLinked({ mail: null, event: ev.uid })
      .then((l) => live && setLinked(l))
      .catch(() => live && setLinked([]))
    return () => {
      live = false
    }
  }, [ev.uid])
  // Answering is for a guest who someone else invited.
  const invited = ev.mine !== null && !!ev.organizer && ev.organizer.addr.toLowerCase() !== address.toLowerCase()

  async function run(job: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await job()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto" dir={isAr ? "rtl" : "ltr"}>
        <DialogTitle className={cn("text-lg", ev.cancelled && "line-through")} dir="auto">
          {ev.title || t(copy.noTitle)}
        </DialogTitle>
        <DialogDescription className="mt-1">{whenText(ev, tz, lang, t(copy.allDay))}</DialogDescription>
        <div className="mt-3 flex flex-col gap-3 text-sm">
          {ev.cancelled && <p className="text-destructive">{t(copy.cancelled)}</p>}
          <div className="flex items-center gap-1">
            {isMeeting(ev.location) && !ev.cancelled && (
              <Button asChild size="icon" variant="secondary" className="rounded-full">
                <Link href={meetingHref(lang, ev.uid, ev.title)} aria-label={t(copy.joinMeeting)} title={t(copy.joinMeeting)}>
                  <VideoIcon strokeWidth={1.75} />
                </Link>
              </Button>
            )}
            {isMeeting(ev.location) && !ev.cancelled && guestUrlOf(ev.location) && <CopyGuestLink url={guestUrlOf(ev.location)!} isAr={isAr} />}
            <Button
              size="icon"
              variant="ghost"
              disabled={busy}
              aria-label={t(copy.newNote)}
              title={t(copy.newNote)}
              onClick={() =>
                void run(async () => {
                  const n = await notesCreate({ title: ev.title, mail: null, event: ev.uid })
                  router.push(notesHref(lang, n.path))
                })
              }
            >
              <NotebookPenIcon strokeWidth={1.75} />
            </Button>
          </div>
          {linked.length > 0 && (
            <ul className="grid grid-cols-2 gap-2" aria-label={t(copy.notes)}>
              {linked.map((n) => (
                <li key={n.path}>
                  <NoteTile lang={lang as "ar" | "en"} note={n} compact />
                </li>
              ))}
            </ul>
          )}
          {ev.location && (
            <p dir="auto">
              <span className="text-muted-foreground me-2">{t(copy.location)}</span>
              {ev.location}
            </p>
          )}
          {ev.description && (
            <p className="whitespace-pre-wrap" dir="auto">
              {ev.description}
            </p>
          )}
          {ev.organizer && (
            <p dir="auto">
              <span className="text-muted-foreground me-2">{t(copy.organizer)}</span>
              {ev.organizer.name.trim() || ev.organizer.addr}
            </p>
          )}
          {ev.guests.length > 0 && (
            <div>
              <span className={label}>{t(copy.guests)}</span>
              <ul className="flex flex-col gap-1.5">
                {ev.guests.map((g) => (
                  <GuestRow key={g.addr} g={g} isAr={isAr} />
                ))}
              </ul>
            </div>
          )}
          {invited && !ev.cancelled && (
            <div className="flex flex-wrap items-center gap-2">
              {(["accepted", "tentative", "declined"] as const).map((a) => (
                <Button key={a} size="sm" variant={ev.mine === a ? "default" : "outline"} disabled={busy} onClick={() => run(() => onAnswer(a))}>
                  {t(a === "accepted" ? copy.accept : a === "tentative" ? copy.tentative : copy.decline)}
                </Button>
              ))}
            </div>
          )}
          <ErrorLine error={error} isAr={isAr} />
          {confirming ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className="me-auto text-sm">{t(ev.recurring ? copy.confirmDeleteSeries : copy.confirmDelete)}</span>
              <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                {t(copy.cancel)}
              </Button>
              <Button variant="destructive" onClick={() => run(onDelete)} disabled={busy}>
                {t(busy ? copy.deleting : copy.yes)}
              </Button>
            </div>
          ) : (
            canEdit && (
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setConfirming(true)} disabled={busy}>
                  {t(copy.delete)}
                </Button>
                <Button onClick={onEdit} disabled={busy}>
                  {t(copy.edit)}
                </Button>
              </div>
            )
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
