"use client"

// sales — one job on a slide and opened: its health, when it ran and runs next, and its hands (run now, loop switch, log). The
// question a run may need is asked inside the same card, never in a second dialog.
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"

import { toneOf } from "../jobs/pure"
import { Dot, ErrorLine, Pill, word, type T } from "../support/parts"
import { copy } from "./config"
import { jobStates, slideCopy } from "./config-queue"
import { agoText, clockText, logMeta, loopVerb, type JobRow } from "./jobs"
import type { SalesJobsState } from "./use-sales-jobs"

export const DOT = { green: "ok", red: "fail", amber: "run", gray: "none", blue: "none" } as const

export const jobLabel = (row: JobRow, isAr: boolean): string => (isAr ? row.spec.label.ar || row.spec.label.en : row.spec.label.en || row.spec.label.ar)

/** State, last run, next run and the schedule when the engine Mac says one. */
function Facts({ row, j, t, isAr }: { row: JobRow; j: SalesJobsState; t: T; isAr: boolean }) {
  const { facts, pending } = row
  const lines: [string, string][] = [
    [t(slideCopy.state), pending ? t(copy.waitingMac) : word(jobStates, facts.state, t)],
    [t(slideCopy.lastRun), agoText(facts.lastOk, j.now, isAr) || t(copy.neverRan)],
    [t(slideCopy.nextRun), clockText(facts.next, j.now, isAr)],
    [t(slideCopy.schedule), facts.schedule ?? ""],
  ]
  return (
    <dl className="flex flex-col gap-1.5">
      {lines
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k} className="text-muted-foreground flex items-center justify-between gap-3 text-xs">
            <dt>{k}</dt>
            <dd dir="auto" className="text-foreground min-w-0 truncate">
              {v}
            </dd>
          </div>
        ))}
    </dl>
  )
}

export function JobHead({ row, isAr, className }: { row: JobRow; isAr: boolean; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <Dot tone={DOT[toneOf(row.facts)]} />
      <span dir="auto" className="min-w-0 flex-1 truncate text-sm font-medium">
        {jobLabel(row, isAr)}
      </span>
    </div>
  )
}

export function JobSlide({ row, j, t, isAr, onOpen }: { row: JobRow; j: SalesJobsState; t: T; isAr: boolean; onOpen: () => void }) {
  return (
    <div role="button" tabIndex={0} aria-label={`${t(slideCopy.job)} · ${jobLabel(row, isAr)}`} onClick={onOpen} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())} className="hover:bg-muted/40 flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl p-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
      <JobHead row={row} isAr={isAr} />
      <Facts row={row} j={j} t={t} isAr={isAr} />
    </div>
  )
}

export function JobBody({ row, j, t, isAr }: { row: JobRow; j: SalesJobsState; t: T; isAr: boolean }) {
  const { facts, pending, spec } = row
  const loop = loopVerb(facts)
  const waiting = pending !== null
  const busy = j.busy === spec.key
  const asking = j.confirming?.key === spec.key ? j.confirming : null
  const logShown = j.logShown(row)
  const lines = j.lines(row)
  const meta = logMeta(facts.log, j.now, isAr)
  return (
    <div className="flex flex-col gap-3 p-4">
      <JobHead row={row} isAr={isAr} />
      <Facts row={row} j={j} t={t} isAr={isAr} />
      <ErrorLine error={j.error} />
      {asking ? (
        <div className="bg-muted/60 flex flex-col gap-2 rounded-xl p-3">
          <p dir="auto" className="text-sm">
            {asking.text || t(copy.askRun)}
          </p>
          <div className="flex justify-end gap-2">
            <Pill onClick={j.confirmNo}>{t(copy.cancel)}</Pill>
            <Pill variant="default" onClick={j.confirmYes}>
              {t(copy.yesAnswer)}
            </Pill>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {facts.actions.includes("run") ? (
          <Pill variant="default" disabled={busy || waiting || !!asking} onClick={() => j.request(spec.key, "run")}>
            {t(copy.runNow)}
          </Pill>
        ) : null}
        {logShown ? (
          <Button type="button" size="sm" variant="ghost" className="rounded-full" aria-expanded={j.logOpen(spec.key)} onClick={() => j.toggleLog(spec.key)}>
            {t(copy.log)}
          </Button>
        ) : null}
        {loop ? (
          <label className="text-muted-foreground ms-auto flex items-center gap-2 text-xs">
            {t(facts.paused ? copy.loopOff : copy.loopOn)}
            <Switch checked={!facts.paused} busy={busy} disabled={waiting} aria-label={t(slideCopy.loop)} onCheckedChange={() => j.request(spec.key, loop)} />
          </label>
        ) : null}
      </div>
      {logShown && j.logOpen(spec.key) ? (
        <div className="bg-foreground/5 min-w-0 rounded-md p-2">
          <pre dir="ltr" className="max-h-80 overflow-auto font-mono text-[11px] leading-snug break-all whitespace-pre-wrap">
            {lines === null ? "…" : lines.length === 0 ? t(copy.logEmpty) : lines.join("\n")}
          </pre>
          {meta ? (
            <p dir="ltr" className="text-muted-foreground mt-1 truncate text-[11px]">
              {meta}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
