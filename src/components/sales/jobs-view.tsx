"use client"

// sales — the team's jobs of the selected repo(s): one line each (health dot, short name, "2 hr. ago · next 07:00", run now, loop
// switch) and Sync at the top. The engine Mac drives its own list; a teammate asks the Mac through kun and sees "Waiting for the Mac"
// until the Mac's next tick clears the request, so an ask is never shown as done.
import { PlayIcon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { useLive } from "@/lib/use-live"

import { jobsList, jobsLog, jobsPause, jobsResume, jobsRun, jobsWatch, type JobList } from "../jobs/actions"
import { toneOf } from "../jobs/pure"
import { useInMachine } from "../shell/content"
import { Dot, ErrorLine, Muted, Pill, type T } from "../support/parts"
import { salesMe, teamJobsAsk, teamJobsList, teamJobsWatch } from "./actions"
import { copy } from "./config"
import { SYNC_KEY, asksFirst, hasLog, jobLine, jobRows, logMeta, loopVerb, pendingFor, type JobFacts, type JobRow, type JobSpec } from "./jobs"
import { errorText } from "./show"
import type { JobRequest, TeamJobs, Why } from "./types"

// The same minute the Jobs page uses (use-jobs.ts): Rust reads again while this window holds the lease.
const REFRESH_MS = 60_000
const LOG_LINES = 40

type Verb = "run" | "pause" | "resume"
type Data = { source: "engine" | "team"; facts: JobFacts[]; pending: JobRequest[] }
type Confirming = { key: string; verb: Verb; text: string }

const DOT = { green: "ok", red: "fail", amber: "run", gray: "none", blue: "none" } as const

export function SalesJobs({ jobs, lang }: { jobs: JobSpec[]; lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const [teammate, setTeammate] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<Confirming | null>(null)
  // The rows whose log is open, and the engine Mac's own reads of them (kun's rows carry their tail).
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [own, setOwn] = useState<Record<string, string[]>>({})

  useEffect(() => {
    if (inApp) void salesMe().then((m) => setTeammate(m?.teammate ?? true))
  }, [inApp])
  // The engine Mac reads its own list (the Jobs page's producer, `jobs://live`); when that is unavailable, and on every
  // teammate's computer, it asks kun like anyone else (`sales-jobs://live`). Only the one in use holds a lease.
  const engine = useLive<JobList>({ event: "jobs://live", load: jobsList, watch: jobsWatch, renewMs: REFRESH_MS, enabled: inApp === true && teammate === false })
  const engineOn = engine.value?.available === true
  const team = useLive<TeamJobs>({
    event: "sales-jobs://live",
    load: teamJobsList,
    watch: teamJobsWatch,
    renewMs: REFRESH_MS,
    enabled: inApp === true && teammate !== null && !engineOn && (teammate || engine.loaded),
  })
  const data = useMemo<Data | null>(() => {
    if (engineOn && engine.value) return { source: "engine", facts: engine.value.jobs, pending: [] }
    return team.value ? { source: "team", facts: team.value.jobs, pending: team.value.pending } : null
  }, [engineOn, engine.value, team.value])
  const failed = !engineOn && team.loaded && team.value === null
  const now = engineOn ? engine.now : team.now
  const load = engineOn ? engine.reload : team.reload

  const perform = async (key: string, verb: Verb, confirm: boolean) => {
    if (!data) return
    setBusy(key)
    setError(null)
    try {
      if (data.source === "engine") {
        await (verb === "run" ? jobsRun : verb === "pause" ? jobsPause : jobsResume)(key)
      } else {
        const r = await teamJobsAsk(key, verb, confirm)
        if (!r.ok) {
          if (r.reason === "confirm") return setConfirming({ key, verb, text: whyText(r.why, isAr) })
          throw new Error(t(copy.refused))
        }
      }
      await load()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(null)
    }
  }
  const toggleLog = (key: string) => {
    const closing = open.has(key)
    setOpen((o) => {
      const n = new Set(o)
      if (closing) n.delete(key)
      else n.add(key)
      return n
    })
    if (closing || data?.source !== "engine") return
    // The engine Mac reads its own log (the Jobs page's command); a failed read shows as one line, never as an error banner.
    jobsLog(key, LOG_LINES)
      .then((text) => setOwn((l) => ({ ...l, [key]: text.split("\n").slice(-LOG_LINES) })))
      .catch((e) => setOwn((l) => ({ ...l, [key]: [errorText(e)] })))
  }
  const request = (key: string, verb: Verb) => {
    const spec = jobs.find((j) => j.key === key)
    if (spec && asksFirst(verb, spec.confirm)) setConfirming({ key, verb, text: spec.confirm ? (isAr ? spec.confirm.ar : spec.confirm.en) : "" })
    else void perform(key, verb, false)
  }

  if (!inApp) return null
  if (!data) return <Muted>{t(failed ? copy.jobsFailed : copy.loading)}</Muted>
  const rows = jobRows(jobs, data.facts, data.pending)
  const sync = jobs.some((j) => j.key === SYNC_KEY)
  const syncWaits = pendingFor(data.pending, SYNC_KEY) !== null
  return (
    <div className="flex flex-col gap-2">
      {sync ? (
        <div className="flex items-center justify-between gap-2">
          <Button type="button" size="sm" variant="outline" className="h-7 rounded-full px-3 text-xs" disabled={busy !== null || syncWaits} onClick={() => request(SYNC_KEY, "run")}>
            {busy === SYNC_KEY ? t(copy.syncing) : t(copy.sync)}
          </Button>
          {syncWaits ? <span className="text-muted-foreground text-xs">{t(copy.waitingMac)}</span> : null}
        </div>
      ) : null}
      <ErrorLine error={error} />
      {rows.length === 0 ? <Muted>{t(copy.jobsNone)}</Muted> : null}
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {rows.map((r) => (
          <li key={r.spec.key} className="py-1.5">
            <JobLine
              row={r}
              t={t}
              isAr={isAr}
              now={now}
              busy={busy === r.spec.key}
              onVerb={(v) => request(r.spec.key, v)}
              logShown={hasLog(r.facts, data.source)}
              logOpen={open.has(r.spec.key)}
              onLog={() => toggleLog(r.spec.key)}
              lines={data.source === "engine" ? (own[r.spec.key] ?? null) : (r.facts.log?.lines ?? null)}
            />
          </li>
        ))}
      </ul>
      <Dialog open={confirming !== null} onOpenChange={(o) => !o && setConfirming(null)}>
        <DialogContent>
          <DialogTitle>{t(copy.askRun)}</DialogTitle>
          <DialogDescription className="text-muted-foreground mt-1 text-sm">{confirming?.text}</DialogDescription>
          <div className="mt-4 flex justify-end gap-2">
            <Pill onClick={() => setConfirming(null)}>{t(copy.cancel)}</Pill>
            <Pill
              variant="default"
              onClick={() => {
                const c = confirming
                setConfirming(null)
                if (c) void perform(c.key, c.verb, true)
              }}
            >
              {t(copy.yesAnswer)}
            </Pill>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const whyText = (w: Why | null, isAr: boolean): string => (w ? (isAr ? w.ar || w.en : w.en || w.ar) : "")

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
