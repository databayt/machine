"use client"

// A report the judge held: the words, where it came from, the judge's reason, and the two buttons. Take accepts it and starts
// the fix; Reject asks for one line of why, then closes it. Both go to the `reports` plugin and the list refreshes.
import { useState } from "react"

import { cn } from "@/lib/utils"

import type { Copy } from "../chat/config"
import { COPY, KIND } from "./config"
import { rejectReport, takeReport } from "./actions"
import { reportRef, waited, type Row } from "./pure"

const BTN = "rounded-md border border-border/70 px-2.5 py-1 text-xs transition-colors hover:bg-muted disabled:opacity-50"

interface Props {
  row: Row
  index: number
  focused: boolean
  isAr: boolean
  t: (c: Copy) => string
  now: number
  onOpen: () => void
  onDone: () => void
}

export function ReportRow({ row, index, focused, isAr, t, now, onOpen, onDone }: Props) {
  const ref = reportRef(row)
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await job()
      onDone()
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  const judge = (isAr ? row.reasonAr || row.reason : row.reason || row.reasonAr) ?? ""

  return (
    <div className={cn("flex flex-col transition-colors", focused ? "bg-muted/60" : "hover:bg-muted/50")}>
      <button type="button" onClick={onOpen} aria-current={focused} className="flex w-full min-w-0 items-start gap-3 px-4 pt-3.5 pb-2 text-start">
        <kbd className="text-muted-foreground bg-muted mt-0.5 flex size-5 shrink-0 items-center justify-center rounded text-[11px]">
          {index < 9 ? index + 1 : ""}
        </kbd>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="line-clamp-2 font-medium">
            <bdi>{row.detail || row.title}</bdi>
          </span>
          <span className="text-muted-foreground truncate text-sm">
            {t(KIND[row.kind])} · <bdi>{row.source}</bdi>
            {row.page ? (
              <>
                {" · "}
                <bdi>{row.page}</bdi>
              </>
            ) : null}
            {row.role ? (
              <>
                {" · "}
                <bdi>{row.role}</bdi>
              </>
            ) : null}
          </span>
          {judge ? (
            <span className="text-muted-foreground line-clamp-2 text-xs">
              {t(COPY.judge)} <bdi>{judge}</bdi>
              {row.score != null ? <bdi> ({row.score}/10)</bdi> : null}
            </span>
          ) : null}
        </span>
        <span className="text-muted-foreground shrink-0 text-xs">{waited(row.at, now, isAr)}</span>
      </button>
      {ref ? (
        <div data-row-actions className="flex flex-wrap items-center gap-2 pe-4 pb-3 ps-12">
          {asking ? (
            <>
              <input
                autoFocus
                value={reason}
                maxLength={200}
                placeholder={t(COPY.reasonPlaceholder)}
                onChange={(e) => setReason(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && reason.trim() && !busy) void run(() => rejectReport(ref.repo, ref.number, reason.trim()))
                  if (e.key === "Escape") setAsking(false)
                }}
                className="border-border/70 bg-background min-w-0 flex-1 rounded-md border px-2 py-1 text-xs outline-none"
              />
              <button
                type="button"
                disabled={busy || !reason.trim()}
                className={BTN}
                onClick={() => void run(() => rejectReport(ref.repo, ref.number, reason.trim()))}
              >
                {t(COPY.confirm)}
              </button>
              <button type="button" disabled={busy} className={BTN} onClick={() => setAsking(false)}>
                {t(COPY.cancel)}
              </button>
            </>
          ) : (
            <>
              <button type="button" disabled={busy} className={BTN} onClick={() => void run(() => takeReport(ref.repo, ref.number))}>
                {t(COPY.take)}
              </button>
              <button type="button" disabled={busy} className={BTN} onClick={() => setAsking(true)}>
                {t(COPY.reject)}
              </button>
            </>
          )}
          {error ? (
            <span className="text-destructive basis-full text-xs">
              {t(COPY.failedAct)} <bdi>{error}</bdi>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
