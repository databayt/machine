// sales — the team's jobs on screen: the rows joined from the gear's settings and the engine's facts, and the clock words (the page's clock, Intl).
import type { L } from "../gear/pure.ts"
import { copy } from "./config.ts"
import type { JobRequest, TeamJobLog } from "./types.ts"

/** What the gear's settings say about one job: its key, its short label and the question to ask before it acts (null: none). */
export interface JobSpec {
  key: string
  label: L
  confirm: L | null
}

/** One job's live facts, from the engine's own list or kun's: `Job` and `TeamJob` both fit. */
export interface JobFacts {
  key: string
  state: string
  paused: boolean
  lastOk: string | null
  next: string | null
  actions: string[]
  /** The masked log tail kun carries for a team job (machine#138); the engine Mac's own list has none and reads the log itself. */
  log?: TeamJobLog | null
  /** How the job is scheduled, in words; only the engine Mac's own list says. */
  schedule?: string
}

/** The row a job is on screen: its spec, its facts (unknown to the list: gray and nothing to press) and the request still waiting for the Mac. */
export interface JobRow {
  spec: JobSpec
  facts: JobFacts
  pending: JobRequest | null
}

/** Sync is the button at the top of the Jobs tab, not a row. */
export const SYNC_KEY = "sales-sync"

/** The first request waiting for this job, whichever verb. */
export const pendingFor = (pending: JobRequest[], key: string): JobRequest | null => pending.find((p) => p.key === key) ?? null

/** The rows, in the settings' order, joined to the facts and the pending requests; the Sync job is left out. */
export function jobRows(specs: JobSpec[], facts: JobFacts[], pending: JobRequest[]): JobRow[] {
  const by = new Map(facts.map((f) => [f.key, f]))
  return specs
    .filter((s) => s.key !== SYNC_KEY)
    .map((spec) => ({ spec, facts: by.get(spec.key) ?? { key: spec.key, state: "unknown", paused: false, lastOk: null, next: null, actions: [] }, pending: pendingFor(pending, spec.key) }))
}

/** The verb the loop switch sends: pause while it runs, resume while it is paused; null when the row does not allow it. */
export function loopVerb(f: Pick<JobFacts, "paused" | "actions">): "pause" | "resume" | null {
  const verb = f.paused ? "resume" : "pause"
  return f.actions.includes(verb) ? verb : null
}

/** Whether the row can be run now (the row allows it and no request is waiting for the Mac). */
export const canRun = (f: Pick<JobFacts, "actions">, pending: JobRequest | null): boolean => !pending && f.actions.includes("run")

/** Whether the row shows a Log button: kun's rows only when a tail came with them; the engine Mac's own rows when the job has a log action. */
export const hasLog = (f: Pick<JobFacts, "actions" | "log">, source: "engine" | "team"): boolean => (source === "engine" ? f.actions.includes("log") : !!f.log && f.log.lines.length > 0)

/** "~/…/run.md · 2 hr. ago": where the tail comes from and how old it is; the engine's own read has neither (empty). */
export const logMeta = (log: Pick<TeamJobLog, "path" | "at"> | null | undefined, now: number, isAr: boolean): string => (log ? [log.path, agoText(log.at, now, isAr)].filter(Boolean).join(" · ") : "")

/** Only running a job that has a confirm text asks first; pausing and resuming never do (kun's rule). */
export const asksFirst = (verb: string, confirm: L | null): boolean => confirm !== null && verb === "run"

const LOCALES = (isAr: boolean) => (isAr ? "ar" : "en")

/** "2 hr. ago" / "قبل ساعتين": short and in the page's language; empty for a time that does not parse. */
export function agoText(iso: string | null | undefined, now: number, isAr: boolean): string {
  const at = iso ? Date.parse(iso) : Number.NaN
  if (Number.isNaN(at)) return ""
  const diff = at - now
  const fmt = new Intl.RelativeTimeFormat(LOCALES(isAr), { numeric: "auto", style: "short" })
  for (const [unit, ms] of [["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000]] as const) if (Math.abs(diff) >= ms) return fmt.format(Math.round(diff / ms), unit)
  return fmt.format(0, "minute")
}

/** "07:00" for a time on the same day as `now`, else "Tue 07:00"; Latin digits in both languages; empty for a time that does not parse. `tz` is for tests. */
export function clockText(iso: string | null | undefined, now: number, isAr: boolean, tz?: string): string {
  const at = iso ? Date.parse(iso) : Number.NaN
  if (Number.isNaN(at)) return ""
  const day = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(ms)
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(at)
  if (day(at) === day(now)) return time
  return `${new Intl.DateTimeFormat(LOCALES(isAr), { weekday: "short", timeZone: tz }).format(at)} ${time}`
}

/** "2 hr. ago · next 07:00": what happened and what is next; either part is left out when unknown. */
export function jobLine(f: Pick<JobFacts, "lastOk" | "next">, now: number, isAr: boolean, tz?: string): string {
  const ago = agoText(f.lastOk, now, isAr)
  const next = clockText(f.next, now, isAr, tz)
  const t = (c: { en: string; ar: string }) => (isAr ? c.ar : c.en)
  return [ago, next && `${t(copy.nextWord)} ${next}`].filter(Boolean).join(" · ")
}
