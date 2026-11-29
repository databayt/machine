// support — the pure half: what the loop's state means for the screen (no React, no IPC, so node can test it).
import type { BenchView, Case, JobRun, KbEntry, StageBench, SupportState } from "./types.ts"

/** The stages of a case, in the order they run (the same list the Rust side checks against). */
export const STAGES = ["ingest", "triage", "diagnose", "draft", "fix", "review", "send", "kb", "done"] as const
/** The lanes a stage can run on or be pinned to. */
export const LANES = ["script", "server", "hermes", "free", "haiku", "claude", "human"] as const
/** The support jobs (`support:<job>` in the run ledger). */
export const JOBS = ["ingest", "sla", "promote", "digest", "ledger", "bench"] as const
/** A stage that can be pinned: every stage but the closed one. */
export const PIN_STAGES = STAGES.filter((s) => s !== "done")

/** The views of the place, as the `view` query value. */
export const VIEWS = ["open", "waiting", "knowledge", "lanes", "jobs"] as const
export type View = (typeof VIEWS)[number]
export const viewOf = (v: string | null): View | null => VIEWS.find((x) => x === v) ?? null

/** A case within this many minutes of its deadline is at risk. */
export const RISK_MINUTES = 120

const MIN = 60_000
const time = (iso: string | null | undefined): number | null => {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}

export const isOpen = (c: Case): boolean => c.stage !== "done"
/** At the human gate: the agent is done and a person must decide. */
export const isWaitingOnMe = (c: Case): boolean => isOpen(c) && c.waitingOn === "human"

/** The tightest deadline first; a case without a deadline last (ties by id, so the order never jumps). */
export function bySla(a: Case, b: Case): number {
  const x = time(a.slaDueAt) ?? Number.POSITIVE_INFINITY
  const y = time(b.slaDueAt) ?? Number.POSITIVE_INFINITY
  return x === y ? a.id.localeCompare(b.id) : x < y ? -1 : 1
}

export const openCases = (cases: Case[]): Case[] => cases.filter(isOpen).sort(bySla)
export const waitingCases = (cases: Case[]): Case[] => cases.filter(isWaitingOnMe).sort(bySla)

export interface Sla {
  /** Minutes until the deadline; negative once past it. Null without a deadline. */
  minutes: number | null
  overdue: boolean
  /** Overdue, or due within [`RISK_MINUTES`]. */
  atRisk: boolean
}

export function slaOf(c: Pick<Case, "slaDueAt">, now: number): Sla {
  const due = time(c.slaDueAt)
  if (due === null) return { minutes: null, overdue: false, atRisk: false }
  const minutes = Math.round((due - now) / MIN)
  return { minutes, overdue: minutes < 0, atRisk: minutes <= RISK_MINUTES }
}

export const atRiskCases = (cases: Case[], now: number): Case[] => openCases(cases).filter((c) => slaOf(c, now).atRisk)

/** Arabic counted noun: the dual for 2, the plural for 3 to 10, the singular accusative from 11. */
function arCount(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one
  if (n === 2) return two
  if (n <= 10) return `${n} ${few}`
  return `${n} ${many}`
}

/** A span as the biggest whole unit: 59 min, 5 h, 3 d. */
export function span(minutes: number, isAr: boolean): string {
  const m = Math.max(0, Math.round(Math.abs(minutes)))
  if (m < 60) return isAr ? arCount(m, "دقيقة", "دقيقتان", "دقائق", "دقيقة") : `${m} min`
  const h = Math.round(m / 60)
  if (h < 48) return isAr ? arCount(h, "ساعة", "ساعتان", "ساعات", "ساعة") : `${h} h`
  const d = Math.round(h / 24)
  return isAr ? arCount(d, "يوم", "يومان", "أيام", "يوماً") : `${d} d`
}

/** "due in 2 h" / "overdue by 3 h"; a case without a deadline reads "no deadline". */
export function slaClock(sla: Sla, isAr: boolean): string {
  if (sla.minutes === null) return isAr ? "بلا موعد" : "no deadline"
  const s = span(sla.minutes, isAr)
  if (sla.overdue) return isAr ? `متأخر ${s}` : `overdue by ${s}`
  return isAr ? `متبقٍ ${s}` : `due in ${s}`
}

/** "5 min ago" / "منذ ٥ دقائق"; an unknown time reads as a dash. */
export function ago(iso: string | null | undefined, now: number, isAr: boolean): string {
  const t = time(iso)
  if (t === null) return "—"
  const minutes = Math.round((now - t) / MIN)
  if (minutes < 1) return isAr ? "الآن" : "just now"
  return isAr ? `منذ ${span(minutes, true)}` : `${span(minutes, false)} ago`
}

/** The `id` of a case in the address, if the list has it. */
export const caseById = (cases: Case[], id: string | null): Case | null => (id ? (cases.find((c) => c.id === id) ?? null) : null)

/** The bench row of a stage, or an empty one so a stage with no data still shows. */
export function stageRow(bench: BenchView, stage: string): StageBench {
  return bench.stages.find((s) => s.stage === stage) ?? { stage, holder: "", pinned: null, livePass: null, lanes: [] }
}

export const percent = (v: number | null): string => (v === null ? "—" : `${Math.round(v * 100)}%`)

/** What the ledger says about a job: ok, failed, running or never run; a job that needs a person counts as failed. */
export type JobTone = "ok" | "fail" | "run" | "none"
export function jobTone(r: JobRun): JobTone {
  if (r.status === "none" || r.status === "") return "none"
  if (r.needsHuman || /fail|error|crash|stale/i.test(r.status)) return "fail"
  if (/run|start|progress/i.test(r.status)) return "run"
  return "ok"
}

export const canRetire = (e: KbEntry): boolean => e.status !== "retired"

/** The numbers on the place's home. */
export function counts(s: SupportState, now: number): { open: number; waiting: number; atRisk: number; kb: number } {
  return {
    open: s.cases.cases.filter(isOpen).length,
    waiting: s.cases.cases.filter(isWaitingOnMe).length,
    atRisk: atRiskCases(s.cases.cases, now).length,
    kb: s.kb.entries.length,
  }
}
