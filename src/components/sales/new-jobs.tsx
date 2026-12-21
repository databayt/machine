"use client"

// sales — the jobs that find leads, one quiet line each: health, when it last ran, and Run now where the job allows it (with its own confirm text).
import { PlayIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { toneOf } from "../jobs/pure"
import { Dot, ErrorLine, Muted } from "../support/parts"
import { Ask } from "./ask"
import { copy } from "./config"
import { DOT, jobLabel } from "./job-card"
import { agoText, canRun, type JobSpec } from "./jobs"
import { newCopy } from "./new-config"
import { useSalesJobs } from "./use-sales-jobs"

export function LeadJobs({ specs, lang }: { specs: JobSpec[]; lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const j = useSalesJobs(specs, lang)
  if (!j.inApp) return null
  if (!j.loaded) return <Muted className="text-xs">{t(j.failed ? copy.jobsFailed : copy.loading)}</Muted>
  return (
    <section className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{t(newCopy.jobs)}</span>
      <ErrorLine error={j.error} />
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {j.rows.map((r) => (
          <li key={r.spec.key} className="flex min-w-0 items-center gap-2 py-1.5 text-sm">
            <Dot tone={DOT[toneOf(r.facts)]} />
            <span dir="auto" className="min-w-0 flex-1 truncate">
              {jobLabel(r, isAr)}
            </span>
            <span className="text-muted-foreground shrink-0 text-xs">{r.pending ? t(copy.waitingMac) : agoText(r.facts.lastOk, j.now, isAr) || t(newCopy.neverRan)}</span>
            {canRun(r.facts, r.pending) ? (
              <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 rounded-full" aria-label={t(copy.runNow)} title={t(copy.runNow)} disabled={j.busy !== null} onClick={() => j.request(r.spec.key, "run")}>
                <PlayIcon className="size-4" aria-hidden />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <Ask open={j.confirming !== null} title={t(copy.askRun)} text={j.confirming?.text || t(newCopy.runAskText)} yes={t(copy.yesAnswer)} no={t(copy.cancel)} onYes={j.confirmYes} onNo={j.confirmNo} />
    </section>
  )
}
