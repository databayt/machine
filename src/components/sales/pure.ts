// sales — the pure half: sorting, percentages, intervals and the view address (no React, no IPC, so node can test it).
import type { Bottleneck, Company, Conv, Opened, SalesState, TodayRow, Wave } from "./types.ts"

/** The views of Sales; each is a tab of the home page gear when Sales is the selected department. */
export const VIEWS = ["today", "wave", "funnel", "templates", "pipeline"] as const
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
