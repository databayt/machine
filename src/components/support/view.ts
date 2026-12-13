// support — what the loop's state means for the screen: views, deadlines and spans, the sentences of config.ts, send and fix words (no React, no IPC, so node can test it).
import type { Copy } from "../chat/config.ts"
import { copy } from "./config.ts"
import type { Attachment, AutoStatus, BenchView, Case, FixDry, FixView, KbEntry, Notice, SendMeta, StageBench, SupportState, TraceLine } from "./types.ts"

/** The stages of a case, in the order they run (the same list the Rust side checks against). */
export const STAGES = ["ingest", "triage", "diagnose", "draft", "fix", "review", "send", "kb", "done"] as const
/** The lanes a stage can run on or be pinned to. */
export const LANES = ["script", "server", "open", "hermes", "free", "haiku", "claude", "human"] as const
/** The support jobs (`support:<job>` in the run ledger). */
export const JOBS = ["ingest", "sla", "promote", "digest", "ledger", "bench"] as const
/** A stage that can be pinned: every stage but the closed one. */
export const PIN_STAGES = STAGES.filter((s) => s !== "done")

/** The views of the department's other four subs (channels, knowledge, reports): read from files and GitHub, not from the loop's state. */
export const HELP_VIEWS = ["whatsapp", "chatbot", "doors", "health", "guides", "videos", "gaps", "reports", "accepted", "fixing"] as const
export type HelpView = (typeof HELP_VIEWS)[number]
export const helpViewOf = (v: string | null): HelpView | null => HELP_VIEWS.find((x) => x === v) ?? null

/** The views of the place, as the `view` query value. */
export const DESK_VIEWS = ["open", "waiting", "knowledge", "lanes", "jobs", "trial"] as const
/** The six views the loop's state draws (the nested tabs of the panel with no gear settings). */
export type DeskView = (typeof DESK_VIEWS)[number]
export const VIEWS = [...DESK_VIEWS, ...HELP_VIEWS] as const
export type View = (typeof VIEWS)[number]
export const viewOf = (v: string | null): View | null => VIEWS.find((x) => x === v) ?? null

/** The gear's own tabs of the Support department: one view each. `support-panel` is kept for the first tab on purpose: older released apps know only that id. */
export type SupportView = "waiting" | "open" | "knowledge" | "trial" | "jobs" | HelpView
const SOURCE_VIEW: Record<string, SupportView> = {
  "support-panel": "waiting",
  "support-open": "open",
  "support-knowledge": "knowledge",
  "support-trial": "trial",
  "support-jobs": "jobs",
  "support-whatsapp": "whatsapp",
  "support-chatbot": "chatbot",
  "support-doors": "doors",
  "support-health": "health",
  "support-guides": "guides",
  "support-videos": "videos",
  "support-gaps": "gaps",
  "support-reports": "reports",
  "support-accepted": "accepted",
  "support-fixing": "fixing",
}
export const SUPPORT_SOURCES: readonly string[] = Object.keys(SOURCE_VIEW)
export const supportViewOfSource = (source: string | null): SupportView | null => (source !== null && Object.hasOwn(SOURCE_VIEW, source) ? SOURCE_VIEW[source] : null)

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

// ---------------------------------------------------------------------------------------------
// The trial: closing cases, marking them, the knowledge form and the scorecard
// ---------------------------------------------------------------------------------------------

/** Who can close a case, as the loop names them. */
export const CLOSERS = ["ali", "ali+agent", "abdout"] as const
export type Closer = (typeof CLOSERS)[number]
export const MARKS = ["up", "down"] as const
export type Mark = (typeof MARKS)[number]

/** The same rule as the Rust side: ASCII letters, digits, . _ -, 1 to 80, not starting with - or . */
export const validId = (s: string): boolean => /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(s) && !s.includes("..")

/** A case somebody closed (or the loop finished): it can be marked and shows who closed it. */
export const isClosed = (c: Case): boolean => c.closedBy !== null || c.stage === "done"
/** A case that can still be closed from here. */
export const canClose = (c: Case): boolean => !isClosed(c)
/** The prompt "Diagnose with agent" opens the chat with. Fixed English: it is an instruction, not UI copy. */
export function diagnosePrompt(c: Pick<Case, "id" | "school">): string {
  const school = validId(c.school) ? c.school : "alabidae"
  return `school-support ${school} case ${c.id}: read the case, diagnose read-only, draft the reply. Never send, never write prod.`
}

/** The slug typed or picked: trimmed, and only if it is a plain slug. */
export const cleanSlug = (s: string): string | null => (validId(s.trim()) ? s.trim() : null)

/** A time in minutes as a short span ("12 min", "3 h"); unknown reads as a dash. */
export const minutes = (v: number | null, isAr: boolean): string => (v === null ? "—" : span(v, isAr))

/** The door a case came through, in the reader's language; none when the row has no door or an unknown one. */
export function doorLabel(lang: "ar" | "en", door: string | null | undefined): string | null {
  const c = door ? (copy.doors as Record<string, Copy>)[door] : undefined
  return c ? c[lang] : null
}

/** The classifier's verdict (guide, change or both) in the reader's language; none when the row has none or an unknown one. */
export function verdictLabel(lang: "ar" | "en", kind: string | null | undefined): string | null {
  const c = kind ? (copy.verdicts as Record<string, Copy>)[kind] : undefined
  return c ? c[lang] : null
}

/** The line that says a case's plan is waiting, with its id filled in. */
export const planLine = (lang: "ar" | "en", id: string): string => copy.planWaiting[lang].replace("{id}", id)

/** The kinds of media a case can carry, in the order they show. */
export const MEDIA_KINDS = ["audio", "video", "image", "file"] as const
export type MediaKind = (typeof MEDIA_KINDS)[number]

/** The non-zero counts of a case's media, in [`MEDIA_KINDS`] order; nothing when there is none. */
export function mediaSummary(media: Case["media"] | undefined): { kind: MediaKind; n: number }[] {
  if (!media) return []
  return MEDIA_KINDS.map((kind) => ({ kind, n: media[kind] })).filter((m) => m.n > 0)
}

/** The sentence for a notice, in `lang`; a stale or failed read names when the last good one was. */
export function noticeText(kind: Notice, lastReadAt: string | null, lang: "ar" | "en", now: number): string {
  if (kind === "no-access") return copy.groupsNoAccess[lang]
  const when = lastReadAt ? ago(lastReadAt, now, lang === "ar") : null
  if (kind === "stale") return when ? copy.groupsStale[lang].replace("{time}", when) : copy.groupsStaleNever[lang]
  return when ? copy.groupsError[lang].replace("{time}", when) : copy.groupsErrorNever[lang]
}

// ---------------------------------------------------------------------------------------------
// Send and apply
// ---------------------------------------------------------------------------------------------

// Where a case's reply stands on its way out.
export type SendPhase = "idle" | "approved" | "sending" | "unknown"

// The loop drops an approval older than this (`loop.mjs outgoing`): after it a person must read the reply again.
export const APPROVAL_MS = 2 * 3_600_000
// An `in-flight` mark older than this means the send died mid-press: it counts as unknown.
export const IN_FLIGHT_MS = 5 * MIN

export const sendOf = (sends: SendMeta[], id: string): SendMeta | null => sends.find((m) => m.caseId === id) ?? null

// `in-flight` is written before every send and removed after it, so a fresh one is "sending now", not a warning.
export function sendPhase(m: SendMeta | null, now: number): SendPhase {
  if (!m) return "idle"
  if (m.unknown === "in-flight") {
    const at = time(m.unknownAt)
    return at !== null && now - at <= IN_FLIGHT_MS ? "sending" : "unknown"
  }
  if (m.unknown) return "unknown"
  if (!m.approved) return "idle"
  const at = time(m.approvedAt)
  return at !== null && now - at > APPROVAL_MS ? "idle" : "approved"
}

// The words an error to the screen is, as Rust sends them; anything else reads as `failed`.
export const ERROR_WORDS = ["bad-input", "not-here", "not-ready", "busy", "changed", "unknown-send", "refused", "timeout", "failed", "no-proposal"] as const
export function errorWord(e: unknown): string {
  const s = e instanceof Error ? e.message : String(e)
  return (ERROR_WORDS as readonly string[]).includes(s) ? s : "failed"
}

// The doors whose `send` delivers at once (the loop's `deliver`); every other case is a WhatsApp case.
export const isInAppDoor = (door: string | null | undefined): boolean => door === "report" || door === "chatbot"
// A WhatsApp case whose reply can be previewed and approved: at the send stage with a draft.
export const canSendHere = (c: Pick<Case, "door" | "stage" | "draftPath">): boolean => !isInAppDoor(c.door) && c.stage === "send" && c.draftPath !== null

const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "")

// What a proposed fix says to do, in plain words with each person's name (or tag).
export function fixSentence(v: FixView, lang: "ar" | "en"): string {
  const name = (arg: string): string => v.people.find((p) => p.arg === arg)?.name ?? ""
  const template = (copy.fixSentences as Record<string, Copy>)[v.verb]
  if (!template) return ""
  const role = v.role ? ((copy.fixRoles as Record<string, Copy>)[v.role]?.[lang] ?? v.role) : ""
  const sections = v.sections === "all" ? copy.fixAll[lang] : (v.sections ?? "")
  return fill(template[lang], { who: name("who"), from: name("from"), to: name("to"), section: v.sectionName ?? copy.fixSectionOnly[lang], sections, role })
}

// "12 timetable slots · 2 subject links" from a dry run's counts, zero counts left out.
export function fixCountsLine(d: Pick<FixDry, "counts">, lang: "ar" | "en"): string {
  return d.counts
    .filter((c) => c.n > 0)
    .map((c) => `${c.n} ${(copy.fixCounts as Record<string, Copy>)[c.name]?.[lang] ?? c.name}`)
    .join(" · ")
}

// The sentence for a refusal word of fix.mjs (or `other`).
export const fixRefusalText = (word: string | null, lang: "ar" | "en"): string => {
  const map = copy.fixRefusals as Record<string, Copy>
  return (map[word ?? "other"] ?? map.other)[lang]
}
// The sentence for a send check's reason.
export const sendReasonText = (reason: string, lang: "ar" | "en"): string => {
  const map = copy.sendReasons as Record<string, Copy>
  return (map[reason] ?? map.other)[lang]
}
// The sentence for an error word.
export const sendErrorText = (word: string, lang: "ar" | "en"): string => {
  const map = copy.sendErrors as Record<string, Copy>
  return (map[word] ?? map.failed)[lang]
}

// ---------------------------------------------------------------------------------------------
// The live queue, the trace and the automatic answer
// ---------------------------------------------------------------------------------------------

/** The columns of the queue, in order (the same list the Rust side checks against). */
export const QUEUES = ["new", "thinking", "waiting", "sent", "followup", "done"] as const
export type Queue = (typeof QUEUES)[number]

/** The queue of a case: the loop's own word, else `done` for a closed stage and `new` for the rest (an older loop wrote none). */
export function queueOf(c: Pick<Case, "queue" | "stage">): Queue {
  return QUEUES.find((q) => q === c.queue) ?? (c.stage === "done" ? "done" : "new")
}

/** Each queue's cases, tightest deadline first. `done` keeps only the most recently updated few, so a long history never fills the screen. */
export const DONE_SHOWN = 5
export function queueColumns(cases: Case[]): Record<Queue, Case[]> {
  const cols: Record<Queue, Case[]> = { new: [], thinking: [], waiting: [], sent: [], followup: [], done: [] }
  for (const c of [...cases].sort(bySla)) cols[queueOf(c)].push(c)
  cols.done = cols.done.sort((a, b) => (time(b.updatedAt) ?? 0) - (time(a.updatedAt) ?? 0)).slice(0, DONE_SHOWN)
  return cols
}

/** The queue as the home's number: every case that is not done. */
export const queueTotal = (cols: Record<Queue, Case[]>): number => QUEUES.filter((q) => q !== "done").reduce((n, q) => n + cols[q].length, 0)

/** What the switch says: `live` sends; `shadow` decides and traces only; the switch may be on while the pack has not enabled sending. */
export type AutoState = "live" | "shadow" | "pack-off" | "off" | "unknown"
export function autoState(s: Pick<AutoStatus, "on" | "enabled" | "mode"> | null): AutoState {
  if (!s) return "unknown"
  if (!s.on) return "off"
  if (s.mode === "live") return "live"
  return s.enabled ? "shadow" : "pack-off"
}

/** The trace's lines for the screen: only the stations the loop has, in the order they were written, each with `ms` as a short word. */
export function stationMs(ms: number | null): string {
  if (ms === null) return ""
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}
export const traceTime = (l: Pick<TraceLine, "at">): string => {
  const t = time(l.at)
  if (t === null) return ""
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

/** A file or link to show: the file's own name, else the link's host, else the slug. */
export function attachLabel(a: Attachment): string {
  if (a.file) return a.file
  if (a.url) {
    try {
      return new URL(a.url).host
    } catch {
      return a.slug
    }
  }
  return a.slug
}
