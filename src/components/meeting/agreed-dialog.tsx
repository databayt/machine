"use client"

// meeting — the one list the person approves: each agreed task with the title, repo, department, owner and priority Claude
// proposes. Nothing is filed before the button; a filed task gets its address in the note, so it is never offered twice.
import { useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

import { tr } from "../chat/config"
import { notesRead } from "../notes/actions"
import { editNote } from "../notes/open"
import { agreedFile, agreedJoin, agreedMark, agreedPlan } from "./agreed-actions"
import { agreedCopy as copy } from "./agreed-config"
import { AgreedRow, type Row } from "./agreed-row"
import type { AgreedPlan, JoinTask } from "./types"

const why = (e: unknown) => String(e instanceof Error ? e.message : e)

export function AgreedDialog({ lang, path, onClose }: { lang: Locale; path: string; onClose: () => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [plan, setPlan] = useState<AgreedPlan | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [join, setJoin] = useState(true)
  const [auto, setAuto] = useState(false)
  const [busy, setBusy] = useState<"file" | "join" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [joined, setJoined] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    notesRead(path)
      .then(agreedPlan)
      .then(
        (p) => {
          if (!live) return
          setPlan(p)
          setRows(p.tasks.map((task) => ({ task, on: task.cleaned, url: null, error: null })))
        },
        (e) => live && setError(why(e)),
      )
    return () => {
      live = false
    }
  }, [path])

  const change = (i: number, part: Partial<Row>) => setRows((all) => all.map((r, n) => (n === i ? { ...r, ...part } : r)))
  const left = rows.filter((r) => r.on && !r.url)

  async function send() {
    if (!plan || busy) return
    setBusy("file")
    setError(null)
    setJoined(null)
    const byHand = !(plan.canJoin && join && auto)
    const filed: JoinTask[] = []
    // One after the other: GitHub slows down a burst, and a failure in one row leaves the rest alone.
    for (const [i, r] of rows.entries()) {
      if (!r.on || r.url) continue
      try {
        const { url } = await agreedFile(r.task, path, byHand)
        filed.push({ task: r.task, url })
        change(i, { url, error: null })
        const marked = await editNote(path, (text) => agreedMark(text, r.task.line, url)).catch(() => false)
        if (!marked) change(i, { error: t(copy.unmarked) })
      } catch (e) {
        change(i, { error: why(e) })
      }
    }
    if (plan.canJoin && join && filed.length) {
      setBusy("join")
      try {
        const out = await agreedJoin(filed, byHand)
        if (out.added) setJoined(`${t(copy.joined)}: ${out.added}`)
        if (out.skipped.length) setError(out.skipped.join("\n"))
      } catch (e) {
        setError(why(e))
      }
    }
    setBusy(null)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir={isAr ? "rtl" : "ltr"} className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t(copy.title)}</DialogTitle>
          <DialogDescription>{t(copy.hint)}</DialogDescription>
        </DialogHeader>
        {!plan && !error && <p role="status" className="text-muted-foreground text-sm">{t(copy.reading)}</p>}
        {plan && rows.length === 0 && <p className="text-muted-foreground text-sm">{t(copy.none)}</p>}
        {rows.some((r) => !r.task.cleaned && !r.url) && <p className="text-sm">{t(copy.raw)}</p>}
        {plan && rows.length > 0 && (
          <ul className="flex flex-col gap-4">
            {rows.map((r, i) => (
              <AgreedRow key={`${i}-${r.task.line}`} row={r} plan={plan} isAr={isAr} disabled={busy !== null} onChange={(part) => change(i, part)} />
            ))}
          </ul>
        )}
        {plan?.canJoin && rows.length > 0 && (
          <div className="flex flex-col gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={join} disabled={busy !== null} onChange={(e) => setJoin(e.target.checked)} />
              {t(copy.join)}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={join && auto} disabled={busy !== null || !join} onChange={(e) => setAuto(e.target.checked)} />
              {t(copy.auto)}
            </label>
          </div>
        )}
        {joined && <p role="status" className="text-sm">{joined}</p>}
        {error && (
          <p role="alert" dir="auto" className="text-destructive text-sm whitespace-pre-line">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" disabled={busy !== null} onClick={onClose}>
            {t(copy.close)}
          </Button>
          <Button type="button" disabled={busy !== null || !left.length || left.some((r) => !r.task.title.trim())} onClick={() => void send()}>
            {t(busy === "file" ? copy.filing : busy === "join" ? copy.joining : copy.file)}
            {!busy && left.length > 0 && <span className="tabular-nums">{left.length}</span>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
