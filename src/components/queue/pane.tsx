"use client"

// queue — the content pane: the toolbar (Edit, Hold / Release, Send first; Cancel and Save while editing), errors in
// place, then the email or its editor. There is no send button: the clock sends.
import { useEffect, useState } from "react"
import { ArrowUpToLine, ChevronLeft, Pause, Pencil, Play } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { BAR, glass } from "../messages/styles"
import type { EmailQueueRow } from "../sales/email-queue-types"
import { emailMove, emailSave, type Move } from "./actions"
import { copy } from "./config"
import { Editor } from "./editor"
import { type Draft, isDirty, problemOf } from "./pure"
import { Reading } from "./reading"

export function QueuePane({
  lang,
  id,
  row,
  draft,
  onDraft,
  onEdit,
  onCancel,
  onBack,
  onRow,
  onSaved,
}: {
  lang: Locale
  id: string | null
  /** The open row, or null when nothing is open or it left the queue. */
  row: EmailQueueRow | null
  /** The words being rewritten for this id, if any. */
  draft: Draft | null
  onDraft: (d: Draft) => void
  onEdit: (row: EmailQueueRow) => void
  onCancel: () => void
  onBack: () => void
  onRow: (row: EmailQueueRow) => void
  onSaved: (row: EmailQueueRow) => void
}) {
  const t = tr(lang === "ar")
  const [busy, setBusy] = useState<Move | "save" | null>(null)
  /** The last refusal, and the email it was about: a late answer is not shown on another one. */
  const [failed, setFailed] = useState<{ at: string | null; text: string } | null>(null)
  useEffect(() => setFailed(null), [id, draft === null])
  const error = failed && failed.at === id ? failed.text : null

  async function run(what: Move | "save", act: () => Promise<EmailQueueRow>, done: (r: EmailQueueRow) => void) {
    setBusy(what)
    setFailed(null)
    try {
      done(await act())
    } catch (e) {
      setFailed({ at: id, text: String(e) })
    } finally {
      setBusy(null)
    }
  }
  const move = (m: Move) => row && void run(m, () => emailMove(m, row.id), onRow)
  const editable = !!row && row.canEdit && row.status !== "sent"
  const held = row?.status === "held"
  const tool = (label: string, icon: React.ReactNode, onClick: () => void) => (
    <Button size="sm" variant="ghost" disabled={busy !== null} onClick={onClick}>
      {icon}
      {label}
    </Button>
  )

  return (
    <>
      <div className={cn(BAR.cls, BAR.h, glass, "box-border")}>
        <Button size="icon-sm" variant="ghost" className="lg:hidden" aria-label={t(copy.back)} title={t(copy.back)} onClick={onBack}>
          <ChevronLeft className="rtl:rotate-180" />
        </Button>
        {draft ? (
          <span className="ms-auto flex items-center gap-1">
            <Button size="sm" variant="ghost" disabled={busy !== null} onClick={onCancel}>
              {t(copy.cancel)}
            </Button>
            <Button
              size="sm"
              disabled={busy !== null || !editable || !isDirty(draft) || problemOf(draft) !== null}
              onClick={() => void run("save", () => emailSave(draft.id, draft.subject, draft.body), onSaved)}
            >
              {t(busy === "save" ? copy.saving : copy.save)}
            </Button>
          </span>
        ) : (
          row &&
          row.status !== "sent" && (
            <>
              {editable && tool(t(copy.edit), <Pencil />, () => onEdit(row))}
              {row.canHold && tool(t(held ? copy.release : copy.hold), held ? <Play /> : <Pause />, () => move(held ? "release" : "hold"))}
              {row.canTop && tool(t(copy.top), <ArrowUpToLine />, () => move("top"))}
            </>
          )
        )}
      </div>
      {error && (
        <p role="alert" className="text-destructive px-5 pt-3 text-sm break-words" dir="auto">
          {error}
        </p>
      )}
      {draft && !editable && <p className="text-muted-foreground px-5 pt-3 text-sm">{t(copy.locked)}</p>}
      {draft ? (
        <Editor lang={lang} draft={draft} onChange={onDraft} />
      ) : row ? (
        <Reading row={row} lang={lang} />
      ) : (
        <p className="text-muted-foreground flex flex-1 items-center justify-center text-sm">{t(id ? copy.gone : copy.noSelection)}</p>
      )}
    </>
  )
}
