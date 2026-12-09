"use client"

// sales — the one small dialog of the CRM board: a guarded move's yes, a note, the owner, or a phone (typed here, sent, and gone).
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

import { ErrorLine, Pill, useAction, type T } from "../support/parts"
import { crmNote, crmUpdate } from "./actions"
import { NOTE_MAX, cleanNote, internationalPhone } from "./board"
import { copy } from "./config"
import type { CrmList, CrmRecord, Why } from "./types"

export type Ask =
  | { kind: "confirm"; rec: CrmRecord; stage: string; why: Why | null }
  | { kind: "note" | "owner" | "phone"; rec: CrmRecord }

/** The one small dialog: a guarded move's yes, a note, the owner, or a phone (typed here, sent, and gone). */
export function AskDialog({ ask, repo, sub, list, t, isAr, onClose, onYes, onChange }: { ask: Ask | null; repo: string; sub: string; list: CrmList; t: T; isAr: boolean; onClose: () => void; onYes: (rec: CrmRecord, stage: string) => void; onChange: () => void }) {
  const act = useAction()
  const [text, setText] = useState("")
  const [owner, setOwner] = useState("")
  const [bad, setBad] = useState(false)
  // A fresh dialog starts empty: a phone typed before is never shown again.
  useEffect(() => {
    setText("")
    setBad(false)
    setOwner(ask && ask.kind === "owner" ? ask.rec.ownerId : "")
  }, [ask])
  const close = () => !act.busy && onClose()
  const done = () => {
    setText("")
    onClose()
    onChange()
  }
  const save = () => {
    if (!ask || ask.kind === "confirm") return
    const rec = ask.rec
    if (ask.kind === "note") {
      const note = cleanNote(text)
      if (note) void act.run(async () => { await crmNote(repo, sub, rec.id, note); done() })
    } else if (ask.kind === "owner") {
      if (owner) void act.run(async () => { await crmUpdate(repo, sub, rec.id, { ownerId: owner }); done() })
    } else {
      const phone = internationalPhone(text)
      if (!phone) return setBad(true)
      void act.run(async () => {
        const r = await crmUpdate(repo, sub, rec.id, { phone })
        if (!r.ok) throw new Error(t(copy.refused))
        done()
      })
    }
  }
  const title = !ask ? "" : ask.kind === "confirm" ? t(copy.sure) : ask.kind === "note" ? t(copy.note) : ask.kind === "owner" ? t(copy.owner) : t(copy.phone)
  return (
    <Dialog open={ask !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        {ask?.kind === "confirm" ? (
          <>
            <DialogDescription className="text-muted-foreground mt-1 text-sm">{ask.why ? (isAr ? ask.why.ar || ask.why.en : ask.why.en || ask.why.ar) : ""}</DialogDescription>
            <div className="mt-4 flex justify-end gap-2">
              <Pill onClick={onClose}>{t(copy.cancel)}</Pill>
              <Pill variant="default" onClick={() => { onClose(); onYes(ask.rec, ask.stage) }}>
                {t(copy.yesAnswer)}
              </Pill>
            </div>
          </>
        ) : ask ? (
          <form className="mt-3 flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save() }}>
            <DialogDescription className="sr-only">{title}</DialogDescription>
            {ask.kind === "owner" ? (
              <select aria-label={t(copy.owner)} value={owner} onChange={(e) => setOwner(e.target.value)} className="bg-muted h-9 rounded-md px-2 text-sm outline-none">
                <option value="">{t(copy.noOwner)}</option>
                {list.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                autoFocus
                dir={ask.kind === "phone" ? "ltr" : "auto"}
                type={ask.kind === "phone" ? "tel" : "text"}
                autoComplete="off"
                value={text}
                maxLength={ask.kind === "note" ? NOTE_MAX : 32}
                placeholder={ask.kind === "phone" ? "+249…" : t(copy.noteLabel)}
                aria-label={title}
                onChange={(e) => { setText(e.target.value); setBad(false) }}
              />
            )}
            {ask.kind === "phone" ? <p className="text-muted-foreground text-xs">{bad ? t(copy.phoneBad) : t(copy.phoneHint)}</p> : null}
            <ErrorLine error={act.error} />
            <div className="flex justify-end gap-2">
              <Pill disabled={act.busy} onClick={close}>
                {t(copy.cancel)}
              </Pill>
              <Button type="submit" size="sm" className="rounded-full" disabled={act.busy || (ask.kind === "owner" && !owner)}>
                {act.busy ? t(copy.saving) : t(copy.save)}
              </Button>
            </div>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
