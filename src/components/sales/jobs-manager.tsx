"use client"

// sales — the jobs' dialogs, in the Social Queue's pattern: `JobsManager` ("config jobs") is every job as a row in a dialog that
// grows out of the card, and a row turns the same card into that job; `JobDialog` is one job opened from its slide.
import { useCallback, useRef, useState } from "react"

import { Dialog } from "@/components/ui/dialog"

import { toneOf } from "../jobs/pure"
import { MorphContent, type Origin } from "../social/morph-content"
import { Dot, ErrorLine, type T } from "../support/parts"
import { copy } from "./config"
import { slideCopy } from "./config-queue"
import { DOT, JobBody, jobLabel } from "./job-card"
import { jobLine, type JobRow } from "./jobs"
import type { SalesJobsState } from "./use-sales-jobs"

type Shared = { j: SalesJobsState; t: T; isAr: boolean }

export function JobDialog({ row, onClose, ...shared }: Shared & { row: JobRow; onClose: () => void }) {
  const [closing, setClosing] = useState(false)
  const { j, t, isAr } = shared
  // An unanswered question does not wait for the next time the card opens.
  const close = useCallback(() => (j.confirmNo(), setClosing(true)), [j])
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      {/* Esc closes the dialog only, not the gear panel behind it (its Esc listener sits on the window). */}
      <MorphContent label={t(slideCopy.job)} closing={closing} onClosed={onClose} width={390} contentKey={row.spec.key} dir={isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()}>
        <JobBody row={row} {...shared} />
      </MorphContent>
    </Dialog>
  )
}

export function JobsManager({ from, onClose, ...shared }: Shared & { /** The card "config jobs" was pressed in: the dialog grows out of it. */ from?: Origin; onClose: () => void }) {
  const { j, t, isAr } = shared
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [closing, setClosing] = useState(false)
  // The list leaves the card while a job is open; it comes back where it was.
  const scrolled = useRef(0)
  const opened = openKey ? (j.rows.find((r) => r.spec.key === openKey) ?? null) : null
  const back = () => (j.confirmNo(), setOpenKey(null))
  return (
    <Dialog open onOpenChange={(o) => !o && (opened ? back() : setClosing(true))}>
      <MorphContent label={t(opened ? slideCopy.job : slideCopy.jobs)} closing={closing} onClosed={onClose} from={from} width={opened ? 390 : (from?.width ?? 688)} contentKey={opened ? opened.spec.key : "list"} dir={isAr ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()}>
        {opened ? (
          <JobBody row={opened} {...shared} />
        ) : (
          <div
            ref={(el) => {
              if (el) el.scrollTop = scrolled.current
            }}
            onScroll={(e) => (scrolled.current = e.currentTarget.scrollTop)}
            className="min-h-0 flex-1 space-y-2 overflow-y-auto px-14 py-5"
          >
            <ErrorLine error={j.error} />
            <ul aria-label={t(slideCopy.jobs)} className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
              {j.rows.map((r) => (
                <li key={r.spec.key}>
                  <button type="button" onClick={() => setOpenKey(r.spec.key)} className="hover:bg-muted/50 flex w-full cursor-pointer items-center gap-3 py-3.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
                    <Dot tone={DOT[toneOf(r.facts)]} />
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span dir="auto" className="truncate text-sm leading-snug">
                        {jobLabel(r, isAr)}
                      </span>
                      <span dir="auto" className="text-muted-foreground truncate text-[11px]">
                        {r.pending ? t(copy.waitingMac) : jobLine(r.facts, j.now, isAr)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </MorphContent>
    </Dialog>
  )
}
