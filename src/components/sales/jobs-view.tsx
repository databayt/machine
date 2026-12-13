"use client"

// sales — the team's jobs of the selected repo(s): one line each (health dot, short name, "2 hr. ago · next 07:00", run now, loop
// switch) and Sync at the top. A teammate sees "Waiting for the Mac" until the Mac's next tick clears the request, so an ask is
// never shown as done. Sales draws the same jobs as slides (jobs-slides.tsx).
import { PlayIcon } from "lucide-react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"

import { toneOf } from "../jobs/pure"
import { Dot, ErrorLine, Muted, Pill, type T } from "../support/parts"
import { copy } from "./config"
import { DOT } from "./job-card"
import { SYNC_KEY, jobLine, logMeta, loopVerb, type JobRow, type JobSpec } from "./jobs"
import { useSalesJobs, type SalesJobsState, type Verb } from "./use-sales-jobs"

export function SalesJobs({ jobs, lang }: { jobs: JobSpec[]; lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const j = useSalesJobs(jobs, lang)

  if (!j.inApp) return null
  if (!j.loaded) return <Muted>{t(j.failed ? copy.jobsFailed : copy.loading)}</Muted>
  return (
    <div className="flex flex-col gap-2">
      <SyncButton j={j} t={t} />
      <ErrorLine error={j.error} />
      {j.rows.length === 0 ? <Muted>{t(copy.jobsNone)}</Muted> : null}
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {j.rows.map((r) => (
          <li key={r.spec.key} className="py-1.5">
            <JobLine
              row={r}
              t={t}
              isAr={isAr}
              now={j.now}
              busy={j.busy === r.spec.key}
              onVerb={(v) => j.request(r.spec.key, v)}
              logShown={j.logShown(r)}
              logOpen={j.logOpen(r.spec.key)}
              onLog={() => j.toggleLog(r.spec.key)}
              lines={j.lines(r)}
            />
          </li>
        ))}
      </ul>
      <Dialog open={j.confirming !== null} onOpenChange={(o) => !o && j.confirmNo()}>
        <DialogContent>
          <DialogTitle>{t(copy.askRun)}</DialogTitle>
          <DialogDescription className="text-muted-foreground mt-1 text-sm">{j.confirming?.text}</DialogDescription>
          <div className="mt-4 flex justify-end gap-2">
            <Pill onClick={j.confirmNo}>{t(copy.cancel)}</Pill>
            <Pill variant="default" onClick={j.confirmYes}>
              {t(copy.yesAnswer)}
            </Pill>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function SyncButton({ j, t }: { j: SalesJobsState; t: T }) {
  if (!j.sync) return null
  return (
    <div className="flex items-center justify-between gap-2">
      <Button type="button" size="sm" variant="outline" className="h-7 rounded-full px-3 text-xs" disabled={j.busy !== null || j.syncWaits} onClick={() => j.request(SYNC_KEY, "run")}>
        {j.busy === SYNC_KEY ? t(copy.syncing) : t(copy.sync)}
      </Button>
      {j.syncWaits ? <span className="text-muted-foreground text-xs">{t(copy.waitingMac)}</span> : null}
    </div>
  )
}

type LineProps = { row: JobRow; t: T; isAr: boolean; now: number; busy: boolean; onVerb: (v: Verb) => void; logShown: boolean; logOpen: boolean; onLog: () => void; lines: string[] | null }

function JobLine({ row, t, isAr, now, busy, onVerb, logShown, logOpen, onLog, lines }: LineProps) {
  const { spec, facts, pending } = row
  const label = isAr ? spec.label.ar || spec.label.en : spec.label.en || spec.label.ar
  const loop = loopVerb(facts)
  const waiting = pending !== null
  const line = waiting ? t(copy.waitingMac) : jobLine(facts, now, isAr)
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <Dot tone={DOT[toneOf(facts)]} />
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-sm">
            {label}
          </p>
          {line ? (
            <p dir="auto" className="text-muted-foreground truncate text-xs">
              {line}
            </p>
          ) : null}
        </div>
        {logShown ? (
          <Button type="button" size="sm" variant="ghost" className="text-muted-foreground h-7 shrink-0 rounded-full px-2 text-xs" aria-expanded={logOpen} onClick={onLog}>
            {t(copy.log)}
          </Button>
        ) : null}
        {facts.actions.includes("run") ? (
          <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 rounded-full" aria-label={t(copy.runNow)} title={t(copy.runNow)} disabled={busy || waiting} onClick={() => onVerb("run")}>
            <PlayIcon className="size-4" aria-hidden />
          </Button>
        ) : null}
        {loop ? <Switch checked={!facts.paused} busy={busy} disabled={waiting} aria-label={facts.paused ? t(copy.loopOff) : t(copy.loopOn)} title={facts.paused ? t(copy.loopOff) : t(copy.loopOn)} onCheckedChange={() => onVerb(loop)} /> : null}
      </div>
      {logShown && logOpen ? (
        <div className="bg-foreground/5 min-w-0 rounded-md p-2">
          <pre dir="ltr" className="max-h-48 overflow-auto font-mono text-[11px] leading-snug break-all whitespace-pre-wrap">
            {lines === null ? "…" : lines.length === 0 ? t(copy.logEmpty) : lines.join("\n")}
          </pre>
          {logMeta(facts.log, now, isAr) ? (
            <p dir="ltr" className="text-muted-foreground mt-1 truncate text-[11px]">
              {logMeta(facts.log, now, isAr)}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
