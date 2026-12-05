// sales — the pure half: sorting, percentages, intervals and the view address (no React, no IPC, so node can test it).
import { type Composed, type L, CRM_RE } from "../gear/pure.ts"
import type { Bottleneck, Company, Conv, FundingProgram, Opened, SalesState, TodayRow, Wave } from "./types.ts"

/** The views of Sales; each is a tab of the home page gear when Sales is the selected department. */
export const VIEWS = ["today", "wave", "funnel", "templates", "pipeline", "funding"] as const
export type View = (typeof VIEWS)[number]
export const viewOf = (v: string | null): View | null => VIEWS.find((x) => x === v) ?? null
/** The tab source a view is drawn for (`departments/sales/settings.json` names it): `sales-<view>`. */
export const SOURCE_PREFIX = "sales-"
export const sourceOf = (view: View): string => `${SOURCE_PREFIX}${view}`
/** The view a gear tab source draws, or null when it is no Sales source. */
export const viewOfSource = (source: string | null): View | null =>
  source && source.startsWith(SOURCE_PREFIX) ? viewOf(source.slice(SOURCE_PREFIX.length)) : null

/** Reply first, then payment, stalled, a draft to send, warm: what costs the most when it waits. */
export const KIND_ORDER = ["reply", "payment", "stall", "draft", "warm"] as const
const kindRank = (k: string): number => {
  const i = (KIND_ORDER as readonly string[]).indexOf(k)
  return i < 0 ? KIND_ORDER.length : i
}

/** Highest priority first, then by kind, then by company id (so the order never jumps). */
export function sortRows(rows: TodayRow[]): TodayRow[] {
  return [...rows].sort((a, b) => b.priority - a.priority || kindRank(a.kind) - kindRank(b.kind) || a.companyId.localeCompare(b.companyId))
}

/** 0.256 → "26%" (one decimal under 10%: "4.5%"); null or not a number → "—". */
export function pct(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return "—"
  const p = rate * 100
  return `${p < 10 && p > 0 ? Math.round(p * 10) / 10 : Math.round(p)}%`
}

/** An interval as "10–50%"; either end missing → "—". */
export function interval(lo: number | null | undefined, hi: number | null | undefined): string {
  if (lo === null || lo === undefined || hi === null || hi === undefined || !Number.isFinite(lo) || !Number.isFinite(hi)) return "—"
  return `${pct(lo).replace("%", "")}–${pct(hi)}`
}

/** "25% [10–50%] n=8"; no conversion yet reads as the sample's absence. */
export function convLine(conv: Conv | null, noSample: string): string {
  return conv ? `${pct(conv.rate)} [${interval(conv.lo, conv.hi)}] n=${conv.n}` : noSample
}

/** A variant's reply rate with its interval: "20% [10–35%]"; no sends yet → "—". */
export function rateLine(rate: number | null, lo: number | null, hi: number | null): string {
  return rate === null ? "—" : `${pct(rate)} [${interval(lo, hi)}]`
}

/** A bar's width in percent of the biggest count; a stage with any count shows at least 2%. */
export function barWidth(count: number, max: number): number {
  if (max <= 0 || count <= 0) return 0
  return Math.max(2, Math.round((count / max) * 100))
}

/** The bottleneck with the highest score (ties: the first in the file); none when the list is empty. */
export function topBottleneck(list: Bottleneck[]): Bottleneck | null {
  let best: Bottleneck | null = null
  for (const b of list) if (best === null || b.score > best.score) best = b
  return best
}

/** 12000 → "12,000"; Latin digits in both languages, so a figure reads the same everywhere. */
export const money = (n: number): string => Math.round(n).toLocaleString("en-US")

/** "2026-12-02T07:00:00Z" → "2026-12-02 07:00"; a value that is not a date shows as it is. */
export function asOfText(iso: string | null | undefined): string {
  if (!iso) return "—"
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso) ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso
}

/** The funnel ladder, in the order a school moves along it; a stage not listed sorts after, by name. */
export const LADDER = ["PROSPECT", "SHORTLISTED", "CONTACTED", "WARM", "DISCOVERY", "DEMO", "TRIAL", "PILOT", "NEGOTIATION", "PAID", "DORMANT"] as const
const ladderRank = (s: string): number => {
  const i = (LADDER as readonly string[]).indexOf(s)
  return i < 0 ? LADDER.length : i
}

export interface Group {
  stage: string
  companies: Company[]
}

/** Companies grouped by stage in ladder order; names sorted inside a group. */
export function groupByStage(companies: Company[]): Group[] {
  const by = new Map<string, Company[]>()
  for (const c of companies) by.set(c.stage, [...(by.get(c.stage) ?? []), c])
  return [...by.entries()]
    .sort(([a], [b]) => ladderRank(a) - ladderRank(b) || a.localeCompare(b))
    .map(([stage, list]) => ({ stage, companies: [...list].sort((x, y) => x.name.localeCompare(y.name) || x.id.localeCompare(y.id)) }))
}

/** id → name from a list of companies. */
export function nameMap(companies: Company[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const c of companies) out[c.id] = c.name
  return out
}

/** A school's name, or the start of its id while the CRM has not answered (never a blank). */
export const nameOf = (names: Record<string, string>, id: string): string => names[id] || id.slice(0, 8)

export const isApproved = (w: Wave | null): boolean => !!w && w.approved !== null

/** The distinct company ids a state names (today and the wave), for one name lookup. */
export function idsOf(state: SalesState): string[] {
  return [...new Set([...state.today.rows.map((r) => r.companyId), ...(state.wave?.rows.map((r) => r.companyId) ?? [])])]
}

/** True once the funnel file holds at least one stage. */
export const hasMetrics = (state: SalesState): boolean => state.metrics.stages.length > 0

/** The text of an error a command rejected with. */
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : typeof e === "string" ? e : "error")


/** The longest note the app sends (the Rust side refuses more). */
export const NOTE_MAX = 500

/** A note as it will be sent: trimmed and cut to [`NOTE_MAX`] characters (not bytes); blank → undefined. */
export function cleanNote(note: string): string | undefined {
  const t = [...note.trim()].slice(0, NOTE_MAX).join("")
  return t === "" ? undefined : t
}

/** What "Mark sent" records after a WhatsApp opened with a wave text: its wave and touch; none when the chat opened bare. */
export function sentTarget(o: Pick<Opened, "withText" | "wave" | "touch">): { wave: string; touch: number | null } | null {
  return o.withText && o.wave ? { wave: o.wave, touch: o.touch } : null
}


// --- funding ---------------------------------------------------------------------------------

/** The statuses a person may move a program to, in the order it travels (the Rust side refuses any other). */
export const FUNDING_STATUSES = ["PREPARING", "SUBMITTED", "INTERVIEW", "ACCEPTED", "REJECTED", "CLAIMED"] as const
export type FundingStatus = (typeof FUNDING_STATUSES)[number]
/** A deadline this close (in days) wears the warning tone. */
export const DEADLINE_WARN_DAYS = 14
const DAY_MS = 86_400_000

export interface DeadlineInfo {
  /** `rolling`: no deadline; `past`: it has gone; `soon`: within [`DEADLINE_WARN_DAYS`]; `later`: further off. */
  kind: "rolling" | "past" | "soon" | "later"
  days: number | null
}

/** Whole days from `now` to the deadline (today = 0, yesterday = -1); a missing or unreadable date is rolling. */
export function deadlineInfo(iso: string | null | undefined, now: Date): DeadlineInfo {
  const at = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(at)) return { kind: "rolling", days: null }
  const days = Math.floor(at / DAY_MS) - Math.floor(now.getTime() / DAY_MS)
  return { kind: days < 0 ? "past" : days <= DEADLINE_WARN_DAYS ? "soon" : "later", days }
}

/** Whether a deadline gets the warning tone: close, or already gone. */
export const isUrgent = (d: DeadlineInfo): boolean => d.kind === "soon" || d.kind === "past"

/** "2026-12-20T12:00:00.000Z" → "2026-12-20". */
export const dayText = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : iso)

/** Wave programs first, then the earliest deadline, no deadline last; name and id keep it steady (the Rust order). */
export function sortPrograms(programs: FundingProgram[]): FundingProgram[] {
  return [...programs].sort(
    (a, b) =>
      Number(b.inWave) - Number(a.inWave) ||
      (a.deadline && b.deadline ? (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0) : a.deadline ? -1 : b.deadline ? 1 : 0) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  )
}

export interface FundingSections {
  wave: FundingProgram[]
  eligible: FundingProgram[]
  review: FundingProgram[]
}

/** This wave; then every other program that is eligible or already being worked; then those still to review. Not-eligible ones are left out. */
export function fundingSections(programs: FundingProgram[]): FundingSections {
  const sorted = sortPrograms(programs)
  return {
    wave: sorted.filter((p) => p.inWave),
    eligible: sorted.filter((p) => !p.inWave && p.status !== "TO_REVIEW" && p.status !== "NOT_ELIGIBLE"),
    review: sorted.filter((p) => !p.inWave && p.status === "TO_REVIEW"),
  }
}

export interface Scorecard {
  submitted: number
  interview: number
  accepted: number
  claimed: number
}

/** How many programs sit in each counted status; with `waveOnly`, just the wave's. */
export function scorecard(programs: FundingProgram[], waveOnly = true): Scorecard {
  const out: Scorecard = { submitted: 0, interview: 0, accepted: 0, claimed: 0 }
  for (const p of programs) {
    if (waveOnly && !p.inWave) continue
    if (p.status === "SUBMITTED") out.submitted++
    else if (p.status === "INTERVIEW") out.interview++
    else if (p.status === "ACCEPTED") out.accepted++
    else if (p.status === "CLAIMED") out.claimed++
  }
  return out
}

/** The link to open for a program: the apply link, else its page; none when it has neither. */
export const openLink = (p: Pick<FundingProgram, "applyUrl" | "programUrl">): string | null => p.applyUrl ?? p.programUrl


// --- the row's formulas (#79) -----------------------------------------------------------------

/** The department formulas a school's row can start in the chat, in the menu's order. */
export const ROW_FORMULAS = [
  { key: "quote", id: "sales.quote.school" },
  { key: "proposal", id: "sales.proposal.write" },
  { key: "qualify", id: "sales.lead.qualify" },
] as const
export type RowFormulaKey = (typeof ROW_FORMULAS)[number]["key"]

/** The CRM slot for a company: the record id only, never a name, phone or message. */
export const crmSlot = (companyId: string): string => `twenty:company:${companyId}`

/** What the gear composes when a row starts a formula: the formula and the `crm` slot; null when the id is not a company id. */
export function rowCompose(formula: string, companyId: string, sentence: L): Composed | null {
  const crm = crmSlot(companyId)
  if (!/^[0-9a-f-]{36}$/i.test(companyId) || !CRM_RE.test(crm)) return null
  return { formula, route: null, record: crm, picks: {}, set: { crm }, sentence, keywords: [], tools: [], workflow: null, missing: [] }
}

// --- owners (#80) -----------------------------------------------------------------------------

export interface Owner {
  id: string
  name: string
}

/** company id → its owner, for the companies that have one with a name. */
export function ownerMap(companies: Company[]): Record<string, Owner> {
  const out: Record<string, Owner> = {}
  for (const c of companies) if (c.ownerId && c.owner) out[c.id] = { id: c.ownerId, name: c.owner }
  return out
}

/** The distinct owners of a set of companies, by name. */
export function ownersOf(companies: Company[]): Owner[] {
  const by = new Map<string, Owner>()
  for (const c of companies) if (c.ownerId && c.owner) by.set(c.ownerId, { id: c.ownerId, name: c.owner })
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

const squash = (s: string): string => s.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, "")

/** The owner this login is: the member whose name equals the login or begins it (login "moutaz-x" is "Moutaz"); null when none or several do. */
export function ownerForLogin(owners: Owner[], login: string): Owner | null {
  const l = squash(login)
  if (l.length < 3) return null
  const hits = owners.filter((o) => {
    const n = squash(o.name.split(/\s+/)[0] ?? "")
    return n.length >= 3 && (n === l || l.startsWith(n) || n.startsWith(l))
  })
  return hits.length === 1 ? hits[0] : null
}

/** Whose rows "Mine" shows: the login's own member, else the owner the person picked (while still an owner of something). */
export function mineOwnerId(owners: Owner[], login: string, picked: string | null): string | null {
  return ownerForLogin(owners, login)?.id ?? (picked && owners.some((o) => o.id === picked) ? picked : null)
}

/** The rows of the owner `mine`; with no owner chosen, nothing is hidden. */
export function filterMine<T extends { companyId: string }>(rows: T[], owners: Record<string, Owner>, mine: string | null): T[] {
  return mine ? rows.filter((r) => owners[r.companyId]?.id === mine) : rows
}

/** "Mine" starts on for a teammate's laptop once there is someone to filter to; a person's own choice wins. */
export const mineDefault = (teammate: boolean, saved: string | null): boolean => (saved === "on" ? true : saved === "off" ? false : teammate)
