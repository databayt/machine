// chat — the home options, scored on the client: the station's superset (`board --all`) re-ranked by the context vector
// on every toggle (sub, block, target, model, effort, gear pick, typed terms) within one frame. No spawn per tap.
// Pure: no React, no IPC (node --test src/components/chat/score.test.ts).
import type { Board } from "../pack/types.ts"
import type { ChatCtx } from "./context-vector.ts"
import { tokenize } from "./keywords.ts"
import { MAX_OPTIONS, type HomeOption } from "./options.ts"

// ---- the wire types of `station.mjs board --all --json` ----------------------------------------------
// Hand-written and kept here (not in pack/types.ts, which ts-rs regenerates and would drop them).

/** What tapping a candidate does: fill a formula, write a prompt, open an app page, run a tool. */
export type CandidateAction = "fill" | "prompt" | "open" | "run"

/** The server-side signals of one candidate (0..1 each); the client computes the rest. */
export interface CandidateBase { waiting: number; continue: number; sprint: number; drive: number; due: number; habit: number; repo: number }

/** One scorable action of the board: a formula or a quick action. */
export interface BoardCandidate {
  /** The formula id or the quick action's id. */
  id: string
  kind: "formula" | "quick"
  action: CandidateAction
  /** `waiting`, `next` or `start`. */
  role: string
  label: { en: string; ar: string }
  icon: string | null
  route: string | null
  /** `build`, `research`, ... or null when unknown. */
  lane: string | null
  /** The slot values handed to `fill`. */
  set: Record<string, string>
  /** A quick action's prompt with `{repo}`, `{block}`, `{sub}`, `{issue}` not substituted. */
  prompt: string | null
  /** The app route an `open` action navigates to. */
  open: string | null
  /** The tool a `run` action executes. */
  exec: { argv: string[] } | null
  repos: string[]
  subs: string[]
  blocks: string[]
  /** Trigger phrases and labels (en + ar), lowercased: for text, sub and block matching. */
  terms: string[]
  base: CandidateBase
  why: string[]
  health_only: boolean
}

/** `board --all`: today's board plus the weights and every candidate. */
export type BoardAll = Board & { weights: Record<string, number>; candidates: BoardCandidate[] }

/** The station's weights (`engine.json board.weights`); used when the board sent none. */
export const DEFAULT_WEIGHTS: Record<string, number> = {
  waiting: 5, continue: 3, sprint: 3, drive: 2, due: 2, habit: 1,
  repo: 2, sub: 2, block: 3, issue: 3, target: 2, pool: 1, typed: 2, dismiss: -2, stale: -1, urgent: 1,
}

const DAY_MS = 86_400_000
/** A dismissal counts for this long. */
export const DISMISS_DAYS = 7
/** Shown this often and never picked makes an option stale. */
export const STALE_SHOWN = 3
/** The most options of one id family on the home. */
export const FAMILY_MAX = 2
/** The pool prompts that join as candidates. */
export const POOL_CANDIDATES = 5
const HALF_LIFE_DAYS = 30

export interface PoolItem { text: string; count: number; lastMs: number }
export interface LogItem { id: string; picks: number; dismissals: number; shown: number; lastDismissMs: number }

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

export interface RankExtras {
  /** The person's own sprint: their open tasks rank a little higher as the end or a due date nears. */
  sprint?: SprintUrgency | null
  /** The gate's pool prompts (frequency, recency). */
  pool?: PoolItem[]
  /** "For you": the turn's items. They are scored (waiting), not pinned. */
  turn?: HomeOption[]
  /** The station log per option id. */
  log?: LogItem[]
  nowMs: number
}

export type OptionKind = "fill" | "prompt" | "open" | "run"

/** A home row plus what scoring knows about it. */
export interface ScoredOption extends HomeOption {
  id: string
  kind: OptionKind
  role: string
  score: number
  /** Why it is here: the station's lines, then the client's signals that contributed. */
  why: string[]
  /** Every signal's raw value, 0..1. */
  sig: Record<string, number>
  open: string | null
  exec: { argv: string[] } | null
}

// ---- helpers ----------------------------------------------------------------------------------------

const norm = (s: string | null | undefined): string => tokenize(s ?? "").map((t) => t.norm).join(" ")
const padded = (s: string | null | undefined): string => ` ${norm(s)} `
const clean = (s: string | null | undefined) => (s ?? "").trim()
/** The text before the last "." — an option's family. */
export const familyOf = (id: string): string => (id.includes(".") ? id.slice(0, id.lastIndexOf(".")) : id)
const ROLE_RANK: Record<string, number> = { waiting: 0, next: 1, start: 2 }
const roleRank = (r: string) => ROLE_RANK[r] ?? 3

const VARS = /\{(repo|block|sub|issue)\}/g
const hasVar = (s: string | null | undefined, name: string) => !!s && s.includes(`{${name}}`)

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

interface Cand {
  c: BoardCandidate
  /** Pre-built row (a turn item or a board candidate after substitution). */
  home: HomeOption
  prompt: string | null
  set: Record<string, string>
  termsN: string[]
  pooled: boolean
  /** Pool signal known up front (a pool candidate is its own match). */
  poolSig?: number
}

function weightOf(w: Record<string, number>, k: string): number {
  const v = w[k] ?? DEFAULT_WEIGHTS[k] ?? 0
  return Number.isFinite(v) ? v : 0
}

function poolWeights(pool: PoolItem[], nowMs: number): number[] {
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

const UNHEALTHY = (h: string) => !!h && !["green", "ok", "healthy"].includes(h.toLowerCase())

function phraseHit(termsN: string[], phraseN: string): boolean {
  if (!phraseN) return false
  const p = ` ${phraseN} `
  return termsN.some((t) => t === phraseN || ` ${t} `.includes(p))
}

// ---- rank -------------------------------------------------------------------------------------------

/**
 * Score every candidate against the context and return the top three. Deterministic: ties break on role (waiting, next,
 * start) and then id. No more than two of one id family unless nothing else is left.
 */
export function rank(cands: BoardCandidate[], ctx: ChatCtx, weights: Record<string, number> | null | undefined, extras: RankExtras): ScoredOption[] {
  const w = weights ?? DEFAULT_WEIGHTS
  const isAr = ctx.lang === "ar"
  const log = new Map((extras.log ?? []).map((l) => [l.id, l]))
  const pool = extras.pool ?? []
  const poolW = poolWeights(pool, extras.nowMs)
  const poolNorm = pool.map((p) => padded(p.text))

  const items = new Map<string, Cand>()
  const show = (c: BoardCandidate) => clean(isAr ? c.label.ar || c.label.en : c.label.en || c.label.ar)

  for (const c of cands) {
    if (!c.id || items.has(c.id)) continue
    if (c.health_only && !UNHEALTHY(ctx.health)) continue
    let prompt: string | null = null
    if (c.prompt) {
      prompt = fillVars(c.prompt, ctx)
      if (prompt === null) continue
    }
    const set: Record<string, string> = {}
    let bad = false
    for (const [k, v] of Object.entries(c.set ?? {})) {
      const f = fillVars(v, ctx)
      if (f === null) { bad = true; break }
      set[k] = f
    }
    if (bad) continue
    const isPrompt = c.action === "prompt"
    const isFill = c.action === "fill"
    const home: HomeOption = {
      key: c.id,
      formula: isFill ? c.id : null,
      logId: c.id,
      label: show(c) || c.id,
      icon: c.icon,
      set,
      prompt: isPrompt ? prompt : null,
      route: c.route,
      refine: isPrompt,
      labelEn: clean(c.label.en) || c.id,
    }
    items.set(c.id, { c, home, prompt, set, termsN: (c.terms ?? []).map(norm).filter(Boolean), pooled: false })
  }

  // "For you": the turn's rows become candidates carrying waiting=1. A row the board already has just gains the signal.
  const waiting = new Set<string>()
  const fromTurn = new Set<string>()
  for (const t of extras.turn ?? []) {
    const id = t.logId ?? t.key
    if (!id) continue
    if (items.has(id)) { waiting.add(id); continue }
    const c: BoardCandidate = {
      id, kind: t.formula ? "formula" : "quick", action: t.formula ? "fill" : "prompt", role: "waiting",
      label: { en: t.labelEn, ar: t.label }, icon: t.icon, route: t.route, lane: null, set: t.set, prompt: t.prompt,
      open: null, exec: null, repos: [], subs: [], blocks: [], terms: [],
      base: { waiting: 1, continue: 0, sprint: 0, drive: 0, due: 0, habit: 0, repo: 0 }, why: ["for you"], health_only: false,
    }
    items.set(id, { c, home: { ...t, key: id }, prompt: t.prompt, set: t.set, termsN: [], pooled: false })
    waiting.add(id)
    fromTurn.add(id)
  }

  // The most-used pool prompts join as prompt candidates; their pool signal is their own weight.
  const order = pool.map((_p, i) => i).sort((a, b) => poolW[b]! - poolW[a]! || pool[a]!.text.localeCompare(pool[b]!.text)).slice(0, POOL_CANDIDATES)
  for (const i of order) {
    const text = clean(pool[i]!.text)
    if (!text) continue
    const id = `pool.${norm(text).replace(/\s+/g, "-").slice(0, 40)}`
    if (items.has(id)) continue
    const c: BoardCandidate = {
      id, kind: "quick", action: "prompt", role: "start", label: { en: text, ar: text }, icon: null, route: null, lane: null,
      set: {}, prompt: text, open: null, exec: null, repos: [], subs: [], blocks: [],
      terms: tokenize(text).map((t) => t.norm).filter((t) => t.length >= 4),
      base: { waiting: 0, continue: 0, sprint: 0, drive: 0, due: 0, habit: 0, repo: 0 }, why: [], health_only: false,
    }
    const home: HomeOption = { key: id, formula: null, logId: id, label: text, icon: null, set: {}, prompt: text, route: null, refine: true, labelEn: text }
    items.set(id, { c, home, prompt: text, set: {}, termsN: c.terms.map(norm), pooled: true, poolSig: poolW[i]! })
  }

  // Gear picks count like typed words: a picked "Fix a bug" lifts the formulas that say it.
  const gearWords = Object.values(ctx.gearPicks ?? {}).flatMap((v) => tokenize(String(v)).map((t) => t.norm)).filter((t) => t.length >= 3)
  const typedN = [...new Set([...ctx.typed, ...gearWords].map(norm).filter(Boolean))]
  const subN = norm(ctx.sub)
  const blockN = norm(ctx.block)
  const nowMs = extras.nowMs
  const urgent = urgencyByFormula(extras.sprint, nowMs)

  const scored: ScoredOption[] = []
  for (const [id, it] of items) {
    const { c } = it
    const sig: Record<string, number> = {}
    const base = c.base ?? ({} as BoardCandidate["base"])
    for (const k of ["waiting", "continue", "sprint", "drive", "due", "habit", "repo"] as const) sig[k] = Number(base[k]) || 0
    if (waiting.has(id)) sig.waiting = 1

    const lc = (a: string[]) => (a ?? []).map(norm)
    const text = `${it.prompt ?? ""} ${Object.values(it.set).join(" ")}`
    sig.sub = ctx.sub && (lc(c.subs).includes(subN) || phraseHit(it.termsN, subN) || hasVar(c.prompt, "sub")) ? 1 : 0
    // A block named by the candidate is a full hit; with no block data, a picked block still means code work, so the
    // build/work lanes get half.
    sig.block = !ctx.block ? 0 : lc(c.blocks).includes(blockN) || phraseHit(it.termsN, blockN) || hasVar(c.prompt, "block") ? 1 : c.lane === "build" || c.lane === "work" ? 0.5 : 0
    sig.issue = ctx.issue && (hasVar(c.prompt, "issue") || Object.values(c.set ?? {}).some((v) => hasVar(v, "issue"))) ? 1 : 0
    const tf = targetFit(ctx.target.kind, c.lane)
    const ef = effortFit(ctx.model, ctx.effort, c.lane)
    sig.target = ef === null ? tf : (tf + ef) / 2

    let hit = 0
    for (const t of typedN) if (phraseHit(it.termsN, t) || (text && padded(text).includes(` ${t} `))) hit++
    sig.typed = typedN.length ? Math.min(1, hit / typedN.length) : 0

    if (it.poolSig !== undefined) sig.pool = it.poolSig
    else {
      let best = 0
      for (let i = 0; i < pool.length; i++) {
        if (poolW[i]! <= best) continue
        if (it.termsN.some((t) => t.length >= 3 && poolNorm[i]!.includes(` ${t} `))) best = poolW[i]!
      }
      sig.pool = best
    }

    const l = log.get(id)
    sig.urgent = urgent.get(id) ?? 0
    sig.dismiss = l && l.dismissals > 0 && l.lastDismissMs > 0 && nowMs - l.lastDismissMs <= DISMISS_DAYS * DAY_MS ? 1 : 0
    sig.stale = l && l.shown >= STALE_SHOWN && l.picks === 0 ? 1 : 0

    let score = 0
    const why = [...(c.why ?? [])]
    for (const [k, v] of Object.entries(sig)) {
      const part = weightOf(w, k) * v
      score += part
    }
    for (const k of ["sub", "block", "issue", "target", "typed", "pool", "urgent", "dismiss", "stale"]) {
      if (!sig[k]) continue
      const label =
        k === "sub" ? `sub: ${ctx.sub}` : k === "block" ? `block: ${ctx.block}` : k === "issue" ? `issue: ${ctx.issue}` :
        k === "target" ? `target: ${ctx.target.kind}${c.lane ? ` ${c.lane}` : ""}` : k === "typed" ? `typed: ${typedN.join(", ")}` :
        k === "pool" ? "often asked" : k === "urgent" ? "your task, due soon" : k === "dismiss" ? "dismissed recently" : "shown, never tapped"
      if (weightOf(w, k) !== 0) why.push(label)
    }
    score = Math.round(score * 1e6) / 1e6

    const kind: OptionKind = c.action
    scored.push({
      ...it.home,
      id,
      kind,
      role: waiting.has(id) ? "waiting" : c.role,
      score,
      why,
      sig,
      open: c.open,
      exec: c.exec,
    })
  }

  scored.sort((a, b) => b.score - a.score || roleRank(a.role) - roleRank(b.role) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  // Diversity: at most FAMILY_MAX of one family; skipped rows backfill only when nothing else is left.
  const out: ScoredOption[] = []
  const skipped: ScoredOption[] = []
  const per = new Map<string, number>()
  let turns = 0
  for (const o of scored) {
    if (out.length >= MAX_OPTIONS) break
    if (fromTurn.has(o.id)) {
      if (turns >= TURN_MAX) { skipped.push(o); continue }
      turns++
    }
    const f = familyOf(o.id)
    const n = per.get(f) ?? 0
    if (n >= FAMILY_MAX) { skipped.push(o); continue }
    per.set(f, n + 1)
    out.push(o)
  }
  for (const o of skipped) {
    if (out.length >= MAX_OPTIONS) break
    out.push(o)
  }
  return out
}

/** One short line per option for the trace's "why these three". */
export function explain(opts: ScoredOption[]): string[] {
  return opts.map((o, i) => {
    const why = o.why.length ? o.why.slice(0, 4).join(", ") : "no signal"
    return `${i + 1}. ${o.labelEn || o.id} (${o.id}) · ${o.score.toFixed(1)} · ${why}`
  })
}
