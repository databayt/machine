"use client"

// sales — the three hands on a school's row (log a touch, mark replied, mark paid) and the draft viewer. Each locks while it runs,
// refreshes the view on success and shows a failure inline; nothing is toasted, so no school's name or note leaves the card.
import { useState } from "react"
import { MoreHorizontalIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"

import { ErrorLine, Pill, useAction, type T } from "../support/parts"
import { logTouch, salesDraft } from "./actions"
import { copy } from "./config"
import { NOTE_MAX, cleanNote } from "./board"
import { ROW_FORMULAS } from "./formulas"
import type { L } from "../gear/pure"
import type { Draft } from "./types"

/** Starts a department formula in the chat for this school: the formula id, the company id (the record, never a name) and the request's sentence. */
export type StartFormula = (formula: string, companyId: string, sentence: L) => void

/** "Mark paid?": one confirmation, then the touch is logged as paid (which also writes the payment ledger on the Mac). */
export function PaidConfirm({ companyId, t, open, onOpenChange, onChange }: { companyId: string; t: T; open: boolean; onOpenChange: (open: boolean) => void; onChange: () => void }) {
  const act = useAction()
  return (
    <Dialog open={open} onOpenChange={(o) => !act.busy && onOpenChange(o)}>
      <DialogContent>
        <DialogTitle>{t(copy.confirmPaid)}</DialogTitle>
        <DialogDescription className="text-muted-foreground mt-1 text-sm">{t(copy.confirmPaidHint)}</DialogDescription>
        <div className="mt-4 flex flex-col gap-3">
          <ErrorLine error={act.error} />
          <div className="flex justify-end gap-2">
            <Pill disabled={act.busy} onClick={() => onOpenChange(false)}>
              {t(copy.cancel)}
            </Pill>
            <Pill
              variant="default"
              disabled={act.busy}
              onClick={() =>
                void act.run(async () => {
                  await logTouch(companyId, "paid")
                  onOpenChange(false)
                  onChange()
                })
              }
            >
              {act.busy ? t(copy.saving) : t(copy.confirm)}
            </Pill>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** The menu items that start a department formula for this school (Quote, Proposal, Qualify); none when the gear gave no starter. */
export function FormulaItems({ companyId, t, onFormula }: { companyId: string; t: T; onFormula?: StartFormula }) {
  if (!onFormula) return null
  return ROW_FORMULAS.map((f) => (
    <DropdownMenuItem key={f.key} onSelect={() => onFormula(f.id, companyId, copy.formulaSentence[f.key])}>
      {t(copy[f.key])}
    </DropdownMenuItem>
  ))
}

export function RowActions({ companyId, t, onChange, size = "pill", onFormula }: { companyId: string; t: T; onChange: () => void; size?: "pill" | "small" | "menu"; onFormula?: StartFormula }) {
  const act = useAction()
  const [noteOpen, setNoteOpen] = useState(false)
  const [paidOpen, setPaidOpen] = useState(false)
  const [note, setNote] = useState("")
  const small = size === "small"

  const record = (kind: "replied" | "note", close?: () => void) =>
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

  // Quote, Proposal, Qualify: each hands the school's record id to the gear, which composes the formula for the chat box.
  const formulaItems = onFormula
    ? ROW_FORMULAS.map((f) => (
        <DropdownMenuItem key={f.key} onSelect={() => onFormula(f.id, companyId, copy.formulaSentence[f.key])}>
          {t(copy[f.key])}
        </DropdownMenuItem>
      ))
    : null

  return (
    <>
      {size === "menu" ? (
        // Today's compact row: the three hands fold into one ⋯ (the failure line is the row's to show).
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="icon" variant="ghost" className="size-7 rounded-full" disabled={act.busy} aria-label={t(copy.more)} title={t(copy.more)}>
              <MoreHorizontalIcon className="size-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="z-[120]">
            <DropdownMenuItem onSelect={() => setNoteOpen(true)}>{t(copy.logTouch)}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => record("replied")}>{t(copy.markReplied)}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setPaidOpen(true)}>{t(copy.markPaid)}</DropdownMenuItem>
            {formulaItems ? <DropdownMenuSeparator /> : null}
            {formulaItems}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {button(t(copy.logTouch), () => setNoteOpen(true))}
          {button(t(copy.markReplied), () => record("replied"))}
          {button(t(copy.markPaid), () => setPaidOpen(true))}
          {formulaItems ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="icon" variant="ghost" className="size-6 rounded-full" aria-label={t(copy.more)} title={t(copy.more)}>
                  <MoreHorizontalIcon className="size-4" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="z-[120]">
                {formulaItems}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      )}
      {size !== "menu" && <ErrorLine error={noteOpen || paidOpen ? null : act.error} />}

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

      <PaidConfirm companyId={companyId} t={t} open={paidOpen} onOpenChange={setPaidOpen} onChange={onChange} />
    </>
  )
}

/**
 * A draft's text, read-only, with a Copy button; opens on click and reads the file only then. `render` places the
 * button and the text apart (Today's row keeps the button on its line and the text under it).
 */
export function DraftViewer({
  companyId,
  t,
  render,
}: {
  companyId: string
  t: T
  render: (button: React.ReactNode, panel: React.ReactNode) => React.ReactNode
}) {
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

  const button = (
    <Button type="button" size="sm" variant="ghost" className="h-7 rounded-full px-3 text-xs" disabled={load.busy} onClick={open ? () => setOpen(false) : show}>
      {open ? t(copy.close) : t(copy.openDraft)}
    </Button>
  )
  const panel = (
    <>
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
  return <>{render(button, panel)}</>
}
