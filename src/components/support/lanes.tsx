"use client"

// support — the Lanes view (each stage: who runs it, how each lane scored, pin it) and the jobs with Run now.
import { PlayIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"

import { Switch } from "../ui/switch"
import { loopStatus, pinStage, runJob, setReadGroups } from "./actions"
import { copy } from "./config"
import { Card, Dot, ErrorLine, Field, Muted, Pill, RowList, useAction, useFlat, word, type T } from "./parts"
import { ago, JOBS, jobTone, LANES, percent, PIN_STAGES, stageRow } from "./pure"
import type { BenchView, Groups, JobRun, StageBench } from "./types"

function Bars({ row, t }: { row: StageBench; t: T }) {
  if (row.lanes.length === 0) return <Muted className="text-xs">{t(copy.noBench)}</Muted>
  return (
    <ul dir="ltr" className="flex flex-col gap-1.5">
      {row.lanes.map((l) => (
        <li key={l.lane} className="grid grid-cols-[5rem_1fr_5.5rem] items-center gap-2 text-xs">
          <span className={"truncate " + (l.lane === row.holder ? "font-medium" : "text-muted-foreground")}>{word(copy.lanesNames, l.lane, (c) => c.en)}</span>
          <span role="progressbar" aria-valuenow={Math.round(l.score)} aria-valuemin={0} aria-valuemax={100} className="bg-muted h-1.5 overflow-hidden rounded-full">
            <span className={"block h-full rounded-full " + (l.lane === row.holder ? "bg-foreground" : "bg-foreground/40")} style={{ width: `${Math.min(100, Math.max(0, l.score))}%` }} />
          </span>
          <span className="text-muted-foreground text-end tabular-nums">
            {Math.round(l.score)} · n={l.n}
          </span>
        </li>
      ))}
    </ul>
  )
}

function Stage({ stage, row, t, onChange }: { stage: string; row: StageBench; t: T; onChange: () => void }) {
  const act = useAction()
  const pin = (lane: string) =>
    void act.run(async () => {
      await pinStage(stage, lane)
      onChange()
    })
  return (
    <li>
      <Card>
        <div className="flex items-center justify-between gap-3">
          <span className="font-medium">{word(copy.stages, stage, t)}</span>
          {row.pinned && <span className="text-muted-foreground text-xs">{t(copy.pinned)}</span>}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t(copy.holder)}>{row.holder ? word(copy.lanesNames, row.holder, t) : "—"}</Field>
          <Field label={t(copy.livePass)}>
            <span dir="ltr">{percent(row.livePass)}</span>
          </Field>
        </div>
        <Bars row={row} t={t} />
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">{t(copy.pin)}</span>
          <select
            value={row.pinned ?? ""}
            disabled={act.busy}
            onChange={(e) => pin(e.target.value || "clear")}
            className="bg-muted/60 h-8 rounded-full border-0 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
          >
            <option value="">{t(copy.unpinned)}</option>
            {LANES.map((l) => (
              <option key={l} value={l}>
                {word(copy.lanesNames, l, t)}
              </option>
            ))}
          </select>
        </label>
        <ErrorLine error={act.error} />
      </Card>
    </li>
  )
}

export function Lanes({ bench, t, onChange }: { bench: BenchView; t: T; onChange: () => void }) {
  return (
    <RowList>
      {PIN_STAGES.map((s) => (
        <Stage key={s} stage={s} row={stageRow(bench, s)} t={t} onChange={onChange} />
      ))}
    </RowList>
  )
}

function Job({ job, run, now, isAr, t, onChange }: { job: string; run: JobRun | undefined; now: number; isAr: boolean; t: T; onChange: () => void }) {
  const act = useAction()
  const tone = run ? jobTone(run) : "none"
  const flat = useFlat()
  const start = () =>
    void act.run(async () => {
      await runJob(job)
      onChange()
    })
  const status = `${tone === "none" ? t(copy.never) : `${run?.status} · ${ago(run?.ts, now, isAr)}`}${run?.needsHuman ? ` · ${t(copy.needsHuman)}` : ""}`
  if (flat)
    return (
      <li className="flex min-w-0 flex-col gap-1 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <Dot tone={act.busy ? "run" : tone} />
          <div className="min-w-0 flex-1">
            <p dir="auto" className="truncate text-sm">
              {word(copy.jobNames, job, t)}
            </p>
            <p dir="auto" className="text-muted-foreground truncate text-xs">
              {act.busy ? t(copy.running) : status}
            </p>
          </div>
          <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 rounded-full" aria-label={t(copy.runNow)} title={t(copy.runNow)} disabled={act.busy} onClick={start}>
            <PlayIcon className="size-4" aria-hidden />
          </Button>
        </div>
        <ErrorLine error={act.error} />
      </li>
    )
  return (
    <li>
      <Card>
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <Dot tone={act.busy ? "run" : tone} />
            <span className="truncate font-medium">{word(copy.jobNames, job, t)}</span>
          </span>
          <Pill disabled={act.busy} onClick={start}>
            {act.busy ? t(copy.running) : t(copy.runNow)}
          </Pill>
        </div>
        <span className="text-muted-foreground text-xs">
          {tone === "none" ? t(copy.never) : `${run?.status} · ${ago(run?.ts, now, isAr)}`}
          {run?.needsHuman ? ` · ${t(copy.needsHuman)}` : ""}
        </span>
        {run?.summary && (
          <span dir="auto" className="text-muted-foreground line-clamp-2 text-xs">
            {run.summary}
          </span>
        )}
        <ErrorLine error={act.error} />
      </Card>
    </li>
  )
}

/** What `loop.mjs status` prints, read once when the view opens. */
function LoopStatus({ t }: { t: T }) {
  const [text, setText] = useState<string | null | false>(null)
  useEffect(() => {
    let live = true
    loopStatus().then(
      (s) => live && setText(s),
      () => live && setText(false),
    )
    return () => {
      live = false
    }
  }, [])
  if (text === null) return null
  return (
    <section className="flex flex-col gap-2">
      <span className="text-muted-foreground text-sm">{t(copy.status)}</span>
      {text === false ? <Muted>{t(copy.statusFailed)}</Muted> : <pre dir="ltr" className="bg-background overflow-x-auto whitespace-pre-wrap rounded-2xl p-4 text-xs">{text || "—"}</pre>}
    </section>
  )
}

/** The switch for reading the school groups every 5 minutes (off until turned on), and when the last read worked. Shown only where this computer can read. */
function ReadGroups({ groups, now, isAr, t, onChange }: { groups: Groups; now: number; isAr: boolean; t: T; onChange: () => void }) {
  const flat = useFlat()
  const act = useAction()
  if (!groups.available) return null
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className={flat ? "truncate text-sm" : "truncate font-medium"}>{t(copy.groupsRead)}</span>
          <span className="text-muted-foreground text-xs">{t(copy.groupsReadHint)}</span>
        </span>
        <Switch
          checked={groups.enabled}
          busy={act.busy}
          aria-label={t(copy.groupsRead)}
          onCheckedChange={(on) =>
            void act.run(async () => {
              await setReadGroups(on)
              onChange()
            })
          }
        />
      </div>
      {groups.enabled && (
        <span className="text-muted-foreground text-xs">
          {t(copy.groupsLast)}: {groups.lastReadAt ? ago(groups.lastReadAt, now, isAr) : t(copy.groupsNoRead)}
        </span>
      )}
      <ErrorLine error={act.error} />
    </Card>
  )
}

export function Jobs({ runs, groups, now, isAr, t, onChange }: { runs: JobRun[]; groups: Groups; now: number; isAr: boolean; t: T; onChange: () => void }) {
  return (
    <>
      <ReadGroups groups={groups} now={now} isAr={isAr} t={t} onChange={onChange} />
      <RowList>
        {JOBS.map((j) => (
          <Job key={j} job={j} run={runs.find((r) => r.job === j)} now={now} isAr={isAr} t={t} onChange={onChange} />
        ))}
      </RowList>
      <LoopStatus t={t} />
    </>
  )
}
