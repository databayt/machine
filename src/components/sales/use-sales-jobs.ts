"use client"

// sales — the team's jobs as the screens use them: the rows, what is being asked, the confirm question and the open logs. The
// engine Mac drives its own list; a teammate asks the Mac through kun.
import { useEffect, useMemo, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { useLive } from "@/lib/use-live"

import { jobsList, jobsLog, jobsPause, jobsResume, jobsRun, jobsWatch, type JobList } from "../jobs/actions"
import { useInMachine } from "../shell/content"
import { salesMe, teamJobsAsk, teamJobsList, teamJobsWatch } from "./actions"
import { copy } from "./config"
import { SYNC_KEY, asksFirst, hasLog, jobRows, pendingFor, type JobFacts, type JobRow, type JobSpec } from "./jobs"
import { errorText } from "./show"
import type { JobRequest, TeamJobs, Why } from "./types"

// The same minute the Jobs page uses (use-jobs.ts): Rust reads again while this window holds the lease.
const REFRESH_MS = 60_000
const LOG_LINES = 40

export type Verb = "run" | "pause" | "resume"
type Data = { source: "engine" | "team"; facts: JobFacts[]; pending: JobRequest[] }
type Confirming = { key: string; verb: Verb; text: string }

export function useSalesJobs(jobs: JobSpec[], lang: Locale) {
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

  const rows: JobRow[] = data ? jobRows(jobs, data.facts, data.pending) : []
  const confirmYes = () => {
    const c = confirming
    setConfirming(null)
    if (c) void perform(c.key, c.verb, true)
  }
  return {
    inApp,
    loaded: data !== null,
    failed,
    now,
    busy,
    error,
    rows,
    /** The Sync button: listed by the settings, and whether an ask for it still waits for the Mac. */
    sync: jobs.some((j) => j.key === SYNC_KEY),
    syncWaits: data ? pendingFor(data.pending, SYNC_KEY) !== null : false,
    request,
    confirming,
    confirmYes,
    confirmNo: () => setConfirming(null),
    logOpen: (key: string) => open.has(key),
    toggleLog,
    logShown: (row: JobRow) => (data ? hasLog(row.facts, data.source) : false),
    lines: (row: JobRow) => (data?.source === "engine" ? (own[row.spec.key] ?? null) : (row.facts.log?.lines ?? null)),
  }
}

export type SalesJobsState = ReturnType<typeof useSalesJobs>

const whyText = (w: Why | null, isAr: boolean): string => (w ? (isAr ? w.ar || w.en : w.en || w.ar) : "")
