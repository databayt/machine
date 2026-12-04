// resume — pure helpers of the Sessions screen: relative time, search, and the resume-all queue
// (node --test src/components/sessions/resume.test.ts). No React, no IPC.

/** The prompt a resumed session gets: the prompt formula, English, one line each way. */
export const RESUME_PROMPT = "Continue where you left off. If the work is already finished, reply with one line saying so."

import { groupSessions, type DayGroup } from "./group.ts"
import { inferBlock } from "../chat/block-name.ts"
import type { Session } from "./types.ts"

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
]

/** "5 minutes ago" / "قبل ٥ دقائق": `sec` and `now` are seconds since the epoch; under a minute reads as "now". */
export function relativeTime(sec: number, now: number, isAr: boolean): string {
  const rtf = new Intl.RelativeTimeFormat(isAr ? "ar" : "en", { numeric: "auto" })
  const diff = Math.round(sec - now)
  const abs = Math.abs(diff)
  for (const [unit, size] of UNITS) {
    if (abs >= size) return rtf.format(Math.trunc(diff / size), unit)
  }
  return rtf.format(0, "second")
}

/** Case-insensitive match of the query against title, department and repo; an empty query keeps everything. */
export function filterSessions<T extends { title?: string | null; department?: string | null; repo?: string | null }>(rows: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...rows]
  return rows.filter((s) => [s.title, s.department, s.repo].some((v) => (v ?? "").toLowerCase().includes(q)))
}

/** A failed run: an `error` event, or `done` with ok false. */
export function isFailure(event: { kind: string; ok?: boolean }): boolean {
  return event.kind === "error" || (event.kind === "done" && event.ok === false)
}

/**
 * Runs `worker` over `items` with at most `limit` in flight. Stops starting new ones once `isCancelled()`;
 * resolves with the items that were never started. Worker errors are the worker's to handle.
 */
export async function runQueue<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
  isCancelled: () => boolean = () => false,
): Promise<T[]> {
  let next = 0
  const lane = async () => {
    while (!isCancelled() && next < items.length) {
      const item = items[next++]
      await worker(item)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane))
  return items.slice(next)
}

// ── grouping and filtering of the Sessions screen ─────────────────────────────────────────────────

export type View = "block" | "department" | "day"
export const VIEWS: readonly View[] = ["block", "department", "day"]

/** Block names per repo, as `listBlocks` returns them (names only). */
export type BlockNames = Readonly<Record<string, readonly string[]>>

/** A session's block: the one it was saved with, else the keyword its title names among its repo's blocks. */
export function blockOf(s: Pick<Session, "block" | "repo" | "title">, names: BlockNames): string | null {
  // An empty block is an explicit "whole repo": the title is not read for one.
  if (s.block != null) return s.block || null
  if (!s.repo) return null
  return inferBlock(s.title ?? "", names[s.repo] ?? [])
}

export interface Group {
  /** Stable key: `repo›block`, `department›sub`, or the day name. */
  key: string
  /** Day view only. */
  day?: DayGroup
  repo?: string | null
  block?: string | null
  department?: string
  sub?: string | null
  /** Newest first. */
  rows: Session[]
}

const newestFirst = (a: Session, b: Session) => b.updated_at - a.updated_at
const latest = (g: Group) => g.rows[0]?.updated_at ?? 0

function bucket(rows: readonly Session[], keyOf: (s: Session) => [string, Partial<Group>]): Group[] {
  const map = new Map<string, Group>()
  for (const s of [...rows].sort(newestFirst)) {
    const [key, head] = keyOf(s)
    const g = map.get(key) ?? { key, ...head, rows: [] }
    g.rows.push(s)
    map.set(key, g)
  }
  return [...map.values()].sort((a, b) => latest(b) - latest(a))
}

/**
 * The groups of one view. Block: `repo › block`, a repo's unblocked chats under the repo, repo-less chats
 * last-keyed "". Department: `department › sub`. Day: Today / Yesterday / … Groups by latest activity.
 */
export function groupBy(view: View, sessions: readonly Session[], names: BlockNames = {}, now = Date.now() / 1000): Group[] {
  if (view === "day") return groupSessions([...sessions], now).map(({ group, rows }) => ({ key: group, day: group, rows }))
  if (view === "department")
    return bucket(sessions, (s) => [`${s.department}›${s.sub ?? ""}`, { department: s.department, sub: s.sub ?? null }])
  return bucket(sessions, (s) => {
    const repo = s.repo ?? null
    const block = repo ? blockOf(s, names) : null
    return [repo ? `${repo}›${block ?? ""}` : "", { repo, block }]
  })
}

export interface Chip {
  key: string
  count: number
}
export interface Filter {
  /** Block view: a repo. Department view: a department. */
  primary: string | null
  /** Block view: a block of that repo. Department view: a sub of that department. */
  secondary: string | null
}
export const NO_FILTER: Filter = { primary: null, secondary: null }

const tally = (keys: (string | null)[]): Chip[] => {
  const count = new Map<string, number>()
  for (const k of keys) if (k) count.set(k, (count.get(k) ?? 0) + 1)
  return [...count].map(([key, n]) => ({ key, count: n })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
}

/** The chip rows of a view: one chip per repo (block view) or department present, then the active one's blocks or subs. */
export function chipRows(view: View, sessions: readonly Session[], filter: Filter, names: BlockNames = {}): { primary: Chip[]; secondary: Chip[] } {
  if (view === "day") return { primary: [], secondary: [] }
  if (view === "department") {
    const inDept = filter.primary ? sessions.filter((s) => s.department === filter.primary) : []
    return { primary: tally(sessions.map((s) => s.department)), secondary: tally(inDept.map((s) => s.sub ?? null)) }
  }
  const inRepo = filter.primary ? sessions.filter((s) => s.repo === filter.primary) : []
  return { primary: tally(sessions.map((s) => s.repo)), secondary: tally(inRepo.map((s) => blockOf(s, names))) }
}

/** The sessions the active chips keep. */
export function applyFilter(view: View, sessions: readonly Session[], filter: Filter, names: BlockNames = {}): Session[] {
  if (view === "day" || !filter.primary) return [...sessions]
  if (view === "department")
    return sessions.filter((s) => s.department === filter.primary && (!filter.secondary || s.sub === filter.secondary))
  return sessions.filter((s) => s.repo === filter.primary && (!filter.secondary || blockOf(s, names) === filter.secondary))
}
