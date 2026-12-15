"use client"

// support — one report of the board: its title, where it came from and what happened to it, and the buttons that fit its stage.
// Take and Reject act on the issue (Reject asks one line of why first); Undo clears the decision; the title opens the detail.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import type { BoardRow } from "../reports/types"
import { rejectReport, takeReport, undoReport } from "./board-actions"
import { canReject, canTake, canUndo, hasDetail, refName, whyOf } from "./board-pure"
import { boardCopy } from "./config-board"
import { ErrorLine, Pill, useAction, type T } from "./parts"
import { ago } from "./view"

function Line({ r, t, isAr, now }: { r: BoardRow; t: T; isAr: boolean; now: number }) {
  const bits: string[] = [r.priority, r.school ?? "", r.role ?? "", r.page ?? "", r.reporters > 1 ? `${r.reporters} ${t(boardCopy.people)}` : "", r.proof !== "none" ? t(boardCopy.proofs[r.proof as keyof typeof boardCopy.proofs] ?? boardCopy.proofs.none) : ""].filter(Boolean)
  return (
    <span className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 text-xs">
      <span dir="ltr" className="tabular-nums">{refName(r)}</span>
      {bits.map((b) => (
        <bdi key={b}>{b}</bdi>
      ))}
      <span>{ago(r.createdAt, now, isAr)}</span>
    </span>
  )
}

export function BoardRowView({ r, lang, now, onOpen, onDone }: { r: BoardRow; lang: Locale; now: number; onOpen: (key: string) => void; onDone: () => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const act = useAction()
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState("")
  const why = whyOf(r, isAr)
  const run = (job: () => Promise<unknown>) =>
    void act.run(async () => {
      await job()
      setAsking(false)
      setReason("")
      onDone()
    })
  const number = r.number ?? 0
  return (
    <li className="flex min-w-0 flex-col gap-1.5 py-2.5">
      <div className="flex min-w-0 items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {hasDetail(r) ? (
            <button type="button" dir="auto" onClick={() => onOpen(r.key)} className="min-w-0 text-start text-sm font-medium hover:underline">
              {r.title}
            </button>
          ) : (
            <span dir="auto" className="min-w-0 text-sm font-medium">{r.title}</span>
          )}
          <Line r={r} t={t} isAr={isAr} now={now} />
          {why ? <span dir="auto" className="text-muted-foreground line-clamp-2 text-xs">{why}</span> : null}
          {r.suggestion ? (
            <span className="text-muted-foreground text-xs">
              {t(boardCopy.suggests)} {t(boardCopy.verdicts[r.suggestion as keyof typeof boardCopy.verdicts] ?? boardCopy.verdicts.take)}
            </span>
          ) : null}
          {r.worker ? (
            <span className="text-muted-foreground text-xs">
              {t(boardCopy.workingOn)} <bdi>{r.worker}</bdi>
            </span>
          ) : null}
          {r.decidedBy ? (
            <span className="text-muted-foreground text-xs">
              {t(boardCopy.decidedBy)} <bdi>{r.decidedBy === "auto" ? t(boardCopy.auto) : r.decidedBy}</bdi>
              {r.commit ? <bdi dir="ltr"> · {r.commit.slice(0, 8)}</bdi> : null}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {asking ? null : (
            <>
              {canTake(r) && <Pill disabled={act.busy} onClick={() => run(() => takeReport(r.repo, number))}>{t(boardCopy.take)}</Pill>}
              {canReject(r) && (
                <Pill variant="ghost" disabled={act.busy} onClick={() => setAsking(true)}>
                  {t(boardCopy.reject)}
                </Pill>
              )}
              {canUndo(r) && (
                <Pill variant="ghost" disabled={act.busy} onClick={() => run(() => undoReport(r.repo, number, r.ref ?? ""))}>
                  {t(boardCopy.undo)}
                </Pill>
              )}
            </>
          )}
        </div>
      </div>
      {asking ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <input
            autoFocus
            value={reason}
            maxLength={200}
            placeholder={t(boardCopy.why)}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && reason.trim() && !act.busy) run(() => rejectReport(r.repo, number, reason.trim()))
              if (e.key === "Escape") setAsking(false)
            }}
            className="border-border/70 bg-background min-w-0 flex-1 rounded-md border px-2 py-1 text-xs outline-none"
          />
          <Pill disabled={act.busy || !reason.trim()} onClick={() => run(() => rejectReport(r.repo, number, reason.trim()))}>{t(boardCopy.confirm)}</Pill>
          <Pill variant="ghost" disabled={act.busy} onClick={() => setAsking(false)}>{t(boardCopy.cancel)}</Pill>
        </div>
      ) : null}
      <ErrorLine error={act.error} />
    </li>
  )
}
