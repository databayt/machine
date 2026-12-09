"use client"

// tasks — the two small dialogs of the Issues view: assign an issue to a teammate, or reply to its thread.
import { useEffect, useState } from "react"

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"

import { ErrorLine, Muted, Pill } from "../support/parts"
import { assignIssue, issueAssignees, replyIssue } from "./actions"
import { issuesCopy as copy } from "./config"
import { type BannerIssue, type Person } from "./issues"

export type Dialogs = { kind: "assign" | "reply"; issue: BannerIssue } | null

export function AssignDialog({ dialog, t, onClose, onDone }: { dialog: Dialogs; t: (c: { en: string; ar: string }) => string; onClose: () => void; onDone: (key: string, p: Person[]) => void }) {
  const open = dialog?.kind === "assign"
  const issue = dialog?.issue
  const [list, setList] = useState<Person[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open || !issue) return
    let live = true
    setList(null)
    setError(null)
    issueAssignees(issue.repo)
      .then((l) => live && setList(l))
      .catch((e) => live && (setList([]), setError(String(e instanceof Error ? e.message : e))))
    return () => {
      live = false
    }
  }, [open, issue])
  const pick = async (login: string) => {
    if (!issue) return
    setBusy(login)
    setError(null)
    try {
      onDone(issue.key, await assignIssue(issue.repo, issue.number, login))
      onClose()
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>{t(copy.assignTo)}</DialogTitle>
        {list === null ? <Muted>{t(copy.loading)}</Muted> : list.length === 0 && !error ? <Muted>{t(copy.noAssignees)}</Muted> : null}
        <div className="flex max-h-64 flex-wrap gap-2 overflow-y-auto">
          {(list ?? []).map((p) => (
            <Pill key={p.login} disabled={busy !== null} onClick={() => void pick(p.login)}>
              {p.login}
            </Pill>
          ))}
        </div>
        <ErrorLine error={error} />
      </DialogContent>
    </Dialog>
  )
}

export function ReplyDialog({ dialog, t, onClose }: { dialog: Dialogs; t: (c: { en: string; ar: string }) => string; onClose: () => void }) {
  const open = dialog?.kind === "reply"
  const issue = dialog?.issue
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setText("")
      setError(null)
    }
  }, [open])
  const send = async () => {
    if (!issue || !text.trim()) return
    setBusy(true)
    setError(null)
    try {
      await replyIssue(issue.repo, issue.number, text.trim())
      onClose()
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>{t(copy.reply)}</DialogTitle>
        <Textarea dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder={t(copy.replyHint)} aria-label={t(copy.reply)} className="min-h-24" />
        <ErrorLine error={error} />
        <div className="flex justify-end gap-2">
          <Pill onClick={onClose}>{t(copy.cancel)}</Pill>
          <Pill variant="default" disabled={busy || !text.trim()} onClick={() => void send()}>
            {t(copy.send)}
          </Pill>
        </div>
      </DialogContent>
    </Dialog>
  )
}
