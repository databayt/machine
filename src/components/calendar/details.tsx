"use client"

// calendar — the details of one event: when, where, the meeting link, the guests and their answers, and the notes linked to it.
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { NotebookPenIcon, VideoIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"

import { CopyGuestLink } from "../meeting/copylink"
import { guestUrlOf, isMeeting, meetingHref } from "../meeting/pure"
import { notesCreate, notesLinked } from "../notes/actions"
import { NoteTile } from "../notes/tile"
import { notesHref } from "../notes/pure"
import type { NoteFile } from "../notes/types"

import { copy } from "./config"
import { ErrorLine, label, tr } from "./dialog-parts"
import { statusText, whenText } from "./words"
import type { Answer, CalEvent, Guest } from "./types"

const dot: Record<Answer, string> = {
  none: "bg-foreground/30",
  accepted: "bg-emerald-500",
  tentative: "bg-amber-500",
  declined: "bg-red-500",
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
