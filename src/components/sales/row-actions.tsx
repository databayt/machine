"use client"

// sales — the three hands on a school's row (log a touch, mark replied, mark paid) and the draft viewer. Each locks while it runs,
// refreshes the view on success and shows a failure inline; nothing is toasted, so no school's name or note leaves the card.
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

import { ErrorLine, Pill, useAction, type T } from "../support/parts"
import { logTouch, salesDraft } from "./actions"
import { copy } from "./config"
import { NOTE_MAX, cleanNote } from "./pure"
import type { Draft } from "./types"

export function RowActions({ companyId, t, onChange, size = "pill" }: { companyId: string; t: T; onChange: () => void; size?: "pill" | "small" }) {
  const act = useAction()
  const [noteOpen, setNoteOpen] = useState(false)
  const [paidOpen, setPaidOpen] = useState(false)
  const [note, setNote] = useState("")
  const small = size === "small"

  const record = (kind: "replied" | "paid" | "note", close?: () => void) =>
    void act.run(async () => {
      await logTouch(companyId, kind, { note: kind === "note" ? cleanNote(note) : undefined })
      close?.()
      if (kind === "note") setNote("")
      onChange()
    })
  const button = (label: string, onClick: () => void) =>
    small ? (
      <Button type="button" size="sm" variant="ghost" className="h-6 rounded-full px-2 text-xs" disabled={act.busy} onClick={onClick}>
        {label}
      </Button>
    ) : (
      <Pill disabled={act.busy} onClick={onClick}>
        {label}
      </Pill>
    )

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {button(t(copy.logTouch), () => setNoteOpen(true))}
        {button(t(copy.markReplied), () => record("replied"))}
        {button(t(copy.markPaid), () => setPaidOpen(true))}
      </div>
      <ErrorLine error={noteOpen || paidOpen ? null : act.error} />

      <Dialog open={noteOpen} onOpenChange={(o) => !act.busy && setNoteOpen(o)}>
        <DialogContent>
          <DialogTitle>{t(copy.logTouch)}</DialogTitle>
          <DialogDescription className="text-muted-foreground mt-1 text-sm">{t(copy.logTouchHint)}</DialogDescription>
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              record("note", () => setNoteOpen(false))
            }}
          >
            <Input dir="auto" value={note} maxLength={NOTE_MAX} placeholder={t(copy.noteLabel)} aria-label={t(copy.noteLabel)} onChange={(e) => setNote(e.target.value)} autoFocus />
            <ErrorLine error={act.error} />
            <div className="flex justify-end gap-2">
              <Pill disabled={act.busy} onClick={() => setNoteOpen(false)}>
                {t(copy.cancel)}
              </Pill>
              <Button type="submit" size="sm" className="rounded-full" disabled={act.busy}>
                {act.busy ? t(copy.saving) : t(copy.save)}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={paidOpen} onOpenChange={(o) => !act.busy && setPaidOpen(o)}>
        <DialogContent>
          <DialogTitle>{t(copy.confirmPaid)}</DialogTitle>
          <DialogDescription className="text-muted-foreground mt-1 text-sm">{t(copy.confirmPaidHint)}</DialogDescription>
          <div className="mt-4 flex flex-col gap-3">
            <ErrorLine error={act.error} />
            <div className="flex justify-end gap-2">
              <Pill disabled={act.busy} onClick={() => setPaidOpen(false)}>
                {t(copy.cancel)}
              </Pill>
              <Pill variant="default" disabled={act.busy} onClick={() => record("paid", () => setPaidOpen(false))}>
                {act.busy ? t(copy.saving) : t(copy.confirm)}
              </Pill>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** A draft's text, read-only, with a Copy button; opens on click and reads the file only then. */
export function DraftViewer({ companyId, t }: { companyId: string; t: T }) {
  const load = useAction()
  const [draft, setDraft] = useState<Draft | null | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)

  const show = () =>
    void load.run(async () => {
      setDraft(await salesDraft(companyId))
      setOpen(true)
    })
  const copyText = async () => {
    if (!draft) return
    try {
      await navigator.clipboard.writeText(draft.text)
      setCopied(true)
      setCopyError(null)
      setTimeout(() => setCopied(false), 1500)
    } catch (e) {
      setCopyError(String(e instanceof Error ? e.message : e))
    }
  }

  return (
    <>
      <Pill variant="default" disabled={load.busy} onClick={open ? () => setOpen(false) : show}>
        {open ? t(copy.close) : t(copy.openDraft)}
      </Pill>
      <ErrorLine error={load.error} />
      {open && draft === null ? <p className="text-muted-foreground text-xs">{t(copy.noDraft)}</p> : null}
      {open && draft ? (
        <div className="flex basis-full flex-col gap-2">
          <p dir="auto" className="bg-muted/60 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl p-3 text-sm leading-relaxed select-text">
            {draft.text}
          </p>
          <div className="flex items-center gap-2">
            <Pill onClick={() => void copyText()}>{copied ? t(copy.copied) : t(copy.copy)}</Pill>
          </div>
          <ErrorLine error={copyError} />
        </div>
      ) : null}
    </>
  )
}
