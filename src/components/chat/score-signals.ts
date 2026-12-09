// chat — the signals the home options are scored by: urgency of the person's own tasks, the pool's weight, how well a lane fits
// the target and the effort, and the words that match. Pure: no React, no IPC (node --test src/components/chat/score.test.ts).
import type { ChatCtx } from "./context-vector.ts"
import { tokenize } from "./keywords.ts"
import { DAY_MS, DEFAULT_WEIGHTS, HALF_LIFE_DAYS, type PoolItem } from "./score-board.ts"

/** The person's own sprint, for the urgency signal: only open tasks of theirs that name a formula count. */
export interface SprintUrgency {
  /** The sprint's last day, `YYYY-MM-DD`. */
  end: string | null
  login: string
  tasks: readonly { formula: string | null; owner: string | null; due: string | null; state: string | null }[]
}

/** Urgency starts this many days before the sprint's end or a task's due date. */
export const URGENT_DAYS = 7
const OVER_STATES = new Set(["done", "closed"])

const endOfDay = (ymd: string | null | undefined): number | null => {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec((ymd ?? "").trim())
  const t = m ? Date.parse(`${m[1]}T23:59:59Z`) : NaN
  return Number.isFinite(t) ? t : null
}

/**
 * How near the sprint's end or the task's due date is, 0..1: 0 a week away or more, rising evenly, 1 on the day or past it. One
 * signal with a cap (its weight is 1, a tenth of what a waiting row gets): it lifts a task's formula a little, never above a choice
 * the person made. Deterministic: the clock is `nowMs`.
 */
export function urgencyOf(task: { due: string | null }, sprintEnd: string | null, nowMs: number): number {
  const ends = [endOfDay(task.due), endOfDay(sprintEnd)].filter((x): x is number => x !== null)
  if (!ends.length) return 0
  const days = (Math.min(...ends) - nowMs) / DAY_MS
  return Math.min(1, Math.max(0, 1 - days / URGENT_DAYS))
}

/** The urgency of each formula the person's own open sprint tasks name (the nearest wins). */
export function urgencyByFormula(s: SprintUrgency | null | undefined, nowMs: number): Map<string, number> {
  const out = new Map<string, number>()
  const me = (s?.login ?? "").trim().toLowerCase()
  if (!s || !me) return out
  for (const t of s.tasks) {
    if (!t.formula || (t.owner ?? "").trim().toLowerCase() !== me || OVER_STATES.has((t.state ?? "").trim().toLowerCase())) continue
    const u = urgencyOf(t, s.end, nowMs)
    if (u > (out.get(t.formula) ?? 0)) out.set(t.formula, u)
  }
  return out
}

// ---- helpers ----------------------------------------------------------------------------------------

export const norm = (s: string | null | undefined): string => tokenize(s ?? "").map((t) => t.norm).join(" ")
export const padded = (s: string | null | undefined): string => ` ${norm(s)} `
export const clean = (s: string | null | undefined) => (s ?? "").trim()
/** The text before the last "." — an option's family. */
export const familyOf = (id: string): string => (id.includes(".") ? id.slice(0, id.lastIndexOf(".")) : id)
const ROLE_RANK: Record<string, number> = { waiting: 0, next: 1, start: 2 }
export const roleRank = (r: string) => ROLE_RANK[r] ?? 3

const VARS = /\{(repo|block|sub|issue)\}/g
export const hasVar = (s: string | null | undefined, name: string) => !!s && s.includes(`{${name}}`)

/** `{repo}`, `{block}`, `{sub}`, `{issue}` filled from the context; null when one has no value. */
export function fillVars(s: string, ctx: Pick<ChatCtx, "repo" | "block" | "sub" | "issue">): string | null {
  const v: Record<string, string> = { repo: ctx.repo, block: ctx.block, sub: ctx.sub, issue: ctx.issue ?? "" }
  let missing = false
  const out = s.replace(VARS, (_m, k: string) => {
    if (!v[k]) missing = true
    return v[k] ?? ""
  })
  return missing ? null : out
}


export function weightOf(w: Record<string, number>, k: string): number {
  const v = w[k] ?? DEFAULT_WEIGHTS[k] ?? 0
  return Number.isFinite(v) ? v : 0
}

export function poolWeights(pool: PoolItem[], nowMs: number): number[] {
  const max = Math.max(1, ...pool.map((p) => p.count))
  return pool.map((p) => {
    const freq = Math.log(1 + Math.max(0, p.count)) / Math.log(1 + max)
    const age = p.lastMs > 0 ? Math.max(0, nowMs - p.lastMs) / DAY_MS : 0
    return freq * 0.5 ** (age / HALF_LIFE_DAYS)
  })
}

/** Lane fit: a code agent builds, a web seat researches, kun's own chat does anything. */
export function targetFit(kind: ChatCtx["target"]["kind"], lane: string | null): number {
  if (kind === "kun" || !lane) return 0.5
  if (kind === "driver") return lane === "build" || lane === "work" || lane === "mechanical" ? 1 : lane === "judge" ? 0.5 : 0
  return lane === "research" || lane === "lookup" || lane === "text" ? 1 : lane === "judge" ? 0.5 : 0
}

/** Effort fit: the chosen model or effort says how deep the work is. Opus or high effort suits judge/work, Haiku or low
 *  suits research/lookup/mechanical, Sonnet or medium suits build. Null when neither is set. */
export function effortFit(model: string, effort: string, lane: string | null): number | null {
  const e = (effort || "").toLowerCase()
  const m = (model || "").toLowerCase()
  const depth = /high|max/.test(e) ? "deep" : e === "low" ? "light" : e === "medium" ? "mid" : m.includes("opus") ? "deep" : m.includes("haiku") ? "light" : m.includes("sonnet") ? "mid" : null
  if (!depth || !lane) return depth ? 0.5 : null
  const deep = lane === "judge" || lane === "work" || lane === "captain"
  const light = lane === "research" || lane === "lookup" || lane === "mechanical" || lane === "text"
  if (depth === "deep") return deep ? 1 : light ? 0 : 0.5
  if (depth === "light") return light ? 1 : deep ? 0 : 0.5
  return lane === "build" ? 1 : 0.5
}

/** At most this many "For you" rows among the three, so the board always has room to answer a toggle. */
export const TURN_MAX = 1

export const UNHEALTHY = (h: string) => !!h && !["green", "ok", "healthy"].includes(h.toLowerCase())

export function phraseHit(termsN: string[], phraseN: string): boolean {
  if (!phraseN) return false
  const p = ` ${phraseN} `
  return termsN.some((t) => t === phraseN || ` ${t} `.includes(p))
}
